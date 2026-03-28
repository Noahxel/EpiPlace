import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import { createCanvas } from "canvas";
import type { CloudEvent } from "@google-cloud/functions-framework";

const db = new Firestore();
const storage = new Storage();
const BUCKET_NAME = process.env.SNAPSHOT_BUCKET || "epiplace-snapshots";
const DISCORD_API_BASE = "https://discord.com/api/v10";
const CHUNK_SIZE = 64;

interface PubSubData {
  message: {
    data: string;
  };
}

interface SnapshotEvent {
  type: string;
  userId: string;
  username: string;
  timestamp: string;
  data: { channelId: string };
  interactionToken: string;
  applicationId: string;
}

ff.cloudEvent("snapshotWorker", async (cloudEvent: CloudEvent<PubSubData>) => {
  const rawData = cloudEvent.data?.message?.data;
  if (!rawData) {
    console.error("No data in Pub/Sub message");
    return;
  }

  const event: SnapshotEvent = JSON.parse(
    Buffer.from(rawData, "base64").toString(),
  );

  try {
    // Fetch all chunks from Firestore
    const chunksSnapshot = await db.collection("chunks").get();

    if (chunksSnapshot.empty) {
      await editInteractionResponse(
        event.applicationId,
        event.interactionToken,
        "Canvas is empty! Nothing to snapshot.",
      );
      return;
    }

    // Determine canvas bounds
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;

    const allPixels: Array<{ x: number; y: number; color: string }> = [];

    chunksSnapshot.forEach((doc) => {
      const chunkId = doc.id; // chunk_X_Y
      const parts = chunkId.split("_");
      const chunkX = parseInt(parts[1]);
      const chunkY = parseInt(parts[2]);
      const data = doc.data();

      if (data.pixels) {
        for (const [key, pixel] of Object.entries(data.pixels)) {
          const [lx, ly] = key.split("_").map(Number);
          const globalX = chunkX * CHUNK_SIZE + lx;
          const globalY = chunkY * CHUNK_SIZE + ly;
          minX = Math.min(minX, globalX);
          minY = Math.min(minY, globalY);
          maxX = Math.max(maxX, globalX);
          maxY = Math.max(maxY, globalY);
          allPixels.push({
            x: globalX,
            y: globalY,
            color: (pixel as { color: string }).color,
          });
        }
      }
    });

    // Generate image
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const scale = Math.max(
      1,
      Math.min(10, Math.floor(1000 / Math.max(width, height))),
    );

    const canvas = createCanvas(width * scale, height * scale);
    const ctx = canvas.getContext("2d");

    // White background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width * scale, height * scale);

    // Draw pixels
    for (const pixel of allPixels) {
      ctx.fillStyle = pixel.color;
      ctx.fillRect(
        (pixel.x - minX) * scale,
        (pixel.y - minY) * scale,
        scale,
        scale,
      );
    }

    // Upload to Cloud Storage
    const filename = `snapshot_${Date.now()}.png`;
    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(filename);
    const buffer = canvas.toBuffer("image/png");

    await file.save(buffer, {
      metadata: { contentType: "image/png" },
    });

    // Make publicly readable
    await file.makePublic();
    const publicUrl = `https://storage.googleapis.com/${BUCKET_NAME}/${filename}`;

    // Update Discord with the snapshot
    await editInteractionResponse(
      event.applicationId,
      event.interactionToken,
      `Canvas snapshot: ${publicUrl}`,
    );

    console.log(`Snapshot generated: ${publicUrl}`);
  } catch (error) {
    console.error("Error generating snapshot:", error);
    await editInteractionResponse(
      event.applicationId,
      event.interactionToken,
      "Failed to generate snapshot.",
    );
  }
});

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
