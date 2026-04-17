import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import { Storage } from "@google-cloud/storage";
import sharp from "sharp";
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

      // Support both nested { pixels: { "X_Y": {...} } } and flat { "pixels.X_Y": {...} }
      const pixelEntries: Array<[string, { color: string }]> = data.pixels
        ? Object.entries(data.pixels)
        : Object.entries(data)
            .filter(([k]) => k.startsWith("pixels."))
            .map(([k, v]) => [k.slice("pixels.".length), v as { color: string }]);

      for (const [key, pixel] of pixelEntries) {
        const [lx, ly] = key.split("_").map(Number);
        const globalX = chunkX * CHUNK_SIZE + lx;
        const globalY = chunkY * CHUNK_SIZE + ly;
        minX = Math.min(minX, globalX);
        minY = Math.min(minY, globalY);
        maxX = Math.max(maxX, globalX);
        maxY = Math.max(maxY, globalY);
        allPixels.push({ x: globalX, y: globalY, color: pixel.color });
      }
    });

    if (allPixels.length === 0) {
      await editInteractionResponse(
        event.applicationId,
        event.interactionToken,
        "Canvas is empty! Nothing to snapshot.",
      );
      return;
    }

    // Generate image
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const scale = Math.max(
      1,
      Math.min(10, Math.floor(1000 / Math.max(width, height))),
    );

    const imgWidth = width * scale;
    const imgHeight = height * scale;

    // RGBA buffer, white background
    const rawPixels = new Uint8Array(imgWidth * imgHeight * 4).fill(255);

    for (const pixel of allPixels) {
      const r = parseInt(pixel.color.slice(1, 3), 16);
      const g = parseInt(pixel.color.slice(3, 5), 16);
      const b = parseInt(pixel.color.slice(5, 7), 16);
      const px = (pixel.x - minX) * scale;
      const py = (pixel.y - minY) * scale;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const idx = ((py + dy) * imgWidth + (px + dx)) * 4;
          rawPixels[idx] = r;
          rawPixels[idx + 1] = g;
          rawPixels[idx + 2] = b;
          rawPixels[idx + 3] = 255;
        }
      }
    }

    const buffer = await sharp(Buffer.from(rawPixels), {
      raw: { width: imgWidth, height: imgHeight, channels: 4 },
    })
      .png()
      .toBuffer();

    // Upload to Cloud Storage
    const filename = `snapshot_${Date.now()}.png`;
    const bucket = storage.bucket(BUCKET_NAME);
    const file = bucket.file(filename);

    await file.save(buffer, {
      metadata: { contentType: "image/png" },
    });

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
