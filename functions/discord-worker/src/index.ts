import * as ff from "@google-cloud/functions-framework";
import { Firestore, Transaction } from "@google-cloud/firestore";
import type { CloudEvent } from "@google-cloud/functions-framework";

const db = new Firestore();
const DISCORD_API_BASE = "https://discord.com/api/v10";
const COOLDOWN_MS = 3_000;
const CHUNK_SIZE = 64;
const FRONTEND_URL = process.env.FRONTEND_URL || "";

interface PubSubData {
  message: {
    data: string;
  };
}

interface DiscordEvent {
  type: string;
  source: string;
  userId: string;
  username: string;
  timestamp: string;
  data: {
    commandName: string;
    options: Array<{ name: string; value: unknown; type: number }>;
    channelId: string;
    guildId: string;
    memberPermissions?: string | null;
  };
  interactionToken: string;
  applicationId: string;
}

const DISCORD_ADMINISTRATOR = 0x8n;

function isAdmin(permissions: string | null | undefined): boolean {
  if (!permissions) return false;
  try {
    return (BigInt(permissions) & DISCORD_ADMINISTRATOR) === DISCORD_ADMINISTRATOR;
  } catch {
    return false;
  }
}

interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

interface DiscordEmbed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
}

async function editInteractionResponse(
  applicationId: string,
  token: string,
  content: string,
): Promise<void> {
  const url = `${DISCORD_API_BASE}/webhooks/${applicationId}/${token}/messages/@original`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    // Token-expired / not-found / 4xx: don't throw (would trigger retry loop on old messages).
    // 5xx from Discord: also don't throw; log and drop so retries don't spam interactions.
    const body = await res.text().catch(() => "");
    console.error(`discord PATCH ${res.status}: ${body.slice(0, 200)}`);
  }
}

async function editInteractionEmbed(
  applicationId: string,
  token: string,
  embed: DiscordEmbed,
): Promise<void> {
  const url = `${DISCORD_API_BASE}/webhooks/${applicationId}/${token}/messages/@original`;
  await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "", embeds: [embed] }),
  });
}

function getOptionValue(
  options: DiscordEvent["data"]["options"],
  name: string,
): unknown | undefined {
  return options.find((o) => o.name === name)?.value;
}

ff.cloudEvent("discordWorker", async (cloudEvent: CloudEvent<PubSubData>) => {
  const rawData = cloudEvent.data?.message?.data;
  if (!rawData) {
    console.error("No data in Pub/Sub message");
    return;
  }

  const event: DiscordEvent = JSON.parse(
    Buffer.from(rawData, "base64").toString(),
  );

  const { applicationId, interactionToken } = event;
  const commandName = event.data.commandName;
  const options = event.data.options || [];

  try {
    switch (commandName) {
      case "draw": {
        const x = getOptionValue(options, "x") as number;
        const y = getOptionValue(options, "y") as number;
        const color = getOptionValue(options, "color") as string;

        if (x == null || y == null || !color) {
          await editInteractionResponse(
            applicationId,
            interactionToken,
            "Usage: /draw x:<number> y:<number> color:<hex>",
          );
          return;
        }

        // Atomic cooldown claim: transactionally reserve the slot so that
        // concurrent /draw invocations for the same user can't all pass.
        const now = Date.now();
        const rateLimitRef = db.collection("rate_limits").doc(event.userId);
        const claim = await db.runTransaction(async (tx: Transaction) => {
          const doc = await tx.get(rateLimitRef);
          if (doc.exists) {
            const last = doc.data()!.lastPlaceTime as number;
            const elapsed = now - last;
            if (elapsed < COOLDOWN_MS) {
              return { allowed: false as const, waitMs: COOLDOWN_MS - elapsed };
            }
          }
          tx.set(rateLimitRef, { lastPlaceTime: now });
          return { allowed: true as const, waitMs: 0 };
        });

        if (!claim.allowed) {
          const waitSec = Math.ceil(claim.waitMs / 1000);
          await editInteractionResponse(
            applicationId,
            interactionToken,
            `⏳ Cooldown active! Wait ${waitSec}s before placing another pixel.`,
          );
          return;
        }

        const { PubSub } = await import("@google-cloud/pubsub");
        const pubsub = new PubSub();
        const topic = pubsub.topic(process.env.PIXEL_TOPIC || "pixel-events");

        await topic.publishMessage({
          data: Buffer.from(
            JSON.stringify({
              type: "PIXEL_DRAW",
              source: "discord",
              userId: event.userId,
              username: event.username,
              timestamp: event.timestamp,
              data: { x, y, color },
            }),
          ),
          attributes: { eventType: "PIXEL_DRAW" },
        });

        await editInteractionResponse(
          applicationId,
          interactionToken,
          `Pixel placed at (${x}, ${y}) with color ${color}`,
        );
        break;
      }

      case "canvas": {
        const [sessionDoc, chunksSnap] = await Promise.all([
          db.collection("sessions").doc("current").get(),
          db.collection("chunks").get(),
        ]);

        const sessionData = sessionDoc.exists
          ? (sessionDoc.data() as {
              status?: string;
              createdAt?: string;
              updatedAt?: string;
            })
          : null;
        const status = sessionData?.status ?? "stopped";

        let pixelCount = 0;
        const uniqueCells = new Set<string>();
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let latestPixelMs = 0;
        const contributors = new Set<string>();

        chunksSnap.forEach((doc) => {
          const parts = doc.id.split("_");
          if (parts.length !== 3 || parts[0] !== "chunk") return;
          const chunkX = Number(parts[1]);
          const chunkY = Number(parts[2]);
          if (!Number.isFinite(chunkX) || !Number.isFinite(chunkY)) return;

          for (const [field, value] of Object.entries(doc.data())) {
            if (!field.startsWith("pixels.")) continue;
            const coords = field.substring(7).split("_");
            if (coords.length !== 2) continue;
            const lx = Number(coords[0]);
            const ly = Number(coords[1]);
            if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
            if (lx < 0 || lx >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_SIZE)
              continue;

            const gx = chunkX * CHUNK_SIZE + lx;
            const gy = chunkY * CHUNK_SIZE + ly;
            pixelCount++;
            uniqueCells.add(`${gx}_${gy}`);
            if (gx < minX) minX = gx;
            if (gx > maxX) maxX = gx;
            if (gy < minY) minY = gy;
            if (gy > maxY) maxY = gy;

            const px = value as { userId?: unknown; updatedAt?: unknown };
            if (typeof px.userId === "string") contributors.add(px.userId);
            if (typeof px.updatedAt === "string") {
              const t = Date.parse(px.updatedAt);
              if (Number.isFinite(t) && t > latestPixelMs) latestPixelMs = t;
            }
          }
        });

        const statusEmoji =
          status === "active" ? "🟢" : status === "paused" ? "🟡" : "🔴";
        const statusLabel =
          status === "active"
            ? "Active"
            : status === "paused"
              ? "Paused"
              : "Stopped";
        const color =
          status === "active"
            ? 0x22c55e
            : status === "paused"
              ? 0xeab308
              : 0x6b7280;

        const fields: DiscordEmbedField[] = [
          {
            name: "Session",
            value: `${statusEmoji} ${statusLabel}`,
            inline: true,
          },
          {
            name: "Pixels drawn",
            value: pixelCount.toLocaleString("en-US"),
            inline: true,
          },
          {
            name: "Unique cells",
            value: uniqueCells.size.toLocaleString("en-US"),
            inline: true,
          },
        ];

        if (pixelCount > 0) {
          fields.push(
            {
              name: "Contributors",
              value: contributors.size.toLocaleString("en-US"),
              inline: true,
            },
            {
              name: "Area",
              value: `${(maxX - minX + 1).toLocaleString("en-US")} × ${(maxY - minY + 1).toLocaleString("en-US")}`,
              inline: true,
            },
            {
              name: "Bounds",
              value: `(${minX}, ${minY}) → (${maxX}, ${maxY})`,
              inline: true,
            },
          );
          if (latestPixelMs > 0) {
            fields.push({
              name: "Last pixel",
              value: `<t:${Math.floor(latestPixelMs / 1000)}:R>`,
              inline: true,
            });
          }
          if (sessionData?.createdAt) {
            const t = Date.parse(sessionData.createdAt);
            if (Number.isFinite(t)) {
              fields.push({
                name: "Session started",
                value: `<t:${Math.floor(t / 1000)}:R>`,
                inline: true,
              });
            }
          }
        }

        const description =
          pixelCount > 0
            ? FRONTEND_URL
              ? `[🖥️ Open the live canvas](${FRONTEND_URL})`
              : undefined
            : "The canvas is empty — be the first to draw with `/draw x:… y:… color:…`";

        const embed: DiscordEmbed = {
          title: "🎨 EpiPlace Canvas",
          description,
          url: FRONTEND_URL || undefined,
          color,
          fields,
          timestamp: new Date().toISOString(),
          footer: {
            text:
              pixelCount > 0
                ? "Use /draw to place a pixel"
                : "Use /draw to get started",
          },
        };

        await editInteractionEmbed(applicationId, interactionToken, embed);
        break;
      }

      case "session": {
        if (!isAdmin(event.data.memberPermissions)) {
          await editInteractionResponse(
            applicationId,
            interactionToken,
            "⛔ This command is restricted to server administrators.",
          );
          return;
        }
        const action = getOptionValue(options, "action") as string;
        const sessionRef = db.collection("sessions").doc("current");

        switch (action) {
          case "start":
            await sessionRef.set(
              {
                status: "active",
                updatedAt: new Date().toISOString(),
              },
              { merge: true },
            );
            await editInteractionResponse(
              applicationId,
              interactionToken,
              "Canvas session started!",
            );
            break;
          case "pause":
            await sessionRef.update({
              status: "paused",
              updatedAt: new Date().toISOString(),
            });
            await editInteractionResponse(
              applicationId,
              interactionToken,
              "Canvas session paused.",
            );
            break;
          case "reset":
            // Clear all chunks
            const chunksRef = db.collection("chunks");
            const chunks = await chunksRef.listDocuments();
            const batch = db.batch();
            chunks.forEach((doc) => batch.delete(doc));
            await batch.commit();
            await sessionRef.set({
              status: "active",
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
            await editInteractionResponse(
              applicationId,
              interactionToken,
              "Canvas reset and session started!",
            );
            break;
          default:
            await editInteractionResponse(
              applicationId,
              interactionToken,
              "Usage: /session action:<start|pause|reset>",
            );
        }
        break;
      }

      case "snapshot": {
        if (!isAdmin(event.data.memberPermissions)) {
          await editInteractionResponse(
            applicationId,
            interactionToken,
            "⛔ Snapshots are restricted to server administrators.",
          );
          return;
        }
        // Publish snapshot event to be handled by snapshot-worker
        const { PubSub } = await import("@google-cloud/pubsub");
        const pubsub = new PubSub();
        const topic = pubsub.topic(
          process.env.SNAPSHOT_TOPIC || "snapshot-events",
        );

        await topic.publishMessage({
          data: Buffer.from(
            JSON.stringify({
              type: "SNAPSHOT",
              source: "discord",
              userId: event.userId,
              username: event.username,
              timestamp: event.timestamp,
              data: { channelId: event.data.channelId },
              interactionToken,
              applicationId,
            }),
          ),
          attributes: { eventType: "SNAPSHOT" },
        });

        await editInteractionResponse(
          applicationId,
          interactionToken,
          "Generating canvas snapshot...",
        );
        break;
      }

      default:
        await editInteractionResponse(
          applicationId,
          interactionToken,
          `Unknown command: ${commandName}`,
        );
    }
  } catch (error) {
    console.error("Error processing Discord command:", error);
    await editInteractionResponse(
      applicationId,
      interactionToken,
      "An error occurred while processing your command.",
    );
  }
});
