import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import type { CloudEvent } from "@google-cloud/functions-framework";

const db = new Firestore();
const DISCORD_API_BASE = "https://discord.com/api/v10";
const COOLDOWN_MS = 3_000;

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
  };
  interactionToken: string;
  applicationId: string;
}

async function editInteractionResponse(
  applicationId: string,
  token: string,
  content: string,
): Promise<void> {
  const url = `${DISCORD_API_BASE}/webhooks/${applicationId}/${token}/messages/@original`;
  await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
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

        // Check cooldown before publishing
        const now = Date.now();
        const rateLimitRef = db.collection("rate_limits").doc(event.userId);
        const rlDoc = await rateLimitRef.get();

        if (rlDoc.exists) {
          const elapsed = now - (rlDoc.data()!.lastPlaceTime as number);
          if (elapsed < COOLDOWN_MS) {
            const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
            await editInteractionResponse(
              applicationId,
              interactionToken,
              `⏳ Cooldown active! Wait ${waitSec}s before placing another pixel.`,
            );
            return;
          }
        }

        // The actual pixel drawing is handled by pixel-worker via Pub/Sub
        // This worker just publishes a PIXEL_DRAW event and confirms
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
        await editInteractionResponse(
          applicationId,
          interactionToken,
          "Use /snapshot to get a picture of the canvas!",
        );
        break;
      }

      case "session": {
        const action = getOptionValue(options, "action") as string;
        // TODO: Check admin permissions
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
