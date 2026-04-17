import * as ff from "@google-cloud/functions-framework";
import { Firestore, FieldValue } from "@google-cloud/firestore";
import type { CloudEvent } from "@google-cloud/functions-framework";

const db = new Firestore();
const COOLDOWN_MS = 3_000;
const CHUNK_SIZE = 64;

interface PubSubData {
  message: {
    data: string;
  };
}

interface PixelEvent {
  type: string;
  source: string;
  userId: string;
  username: string;
  timestamp: string;
  data: {
    x: number;
    y: number;
    color: string;
  };
}

function getChunkId(x: number, y: number): string {
  const chunkX = Math.floor(x / CHUNK_SIZE);
  const chunkY = Math.floor(y / CHUNK_SIZE);
  return `chunk_${chunkX}_${chunkY}`;
}

async function checkCooldown(userId: string): Promise<boolean> {
  const now = Date.now();
  const rateLimitRef = db.collection("rate_limits").doc(userId);

  return db.runTransaction(async (tx) => {
    const doc = await tx.get(rateLimitRef);
    if (doc.exists) {
      const last = doc.data()!.lastPlaceTime as number;
      if (now - last < COOLDOWN_MS) return false;
    }
    tx.set(rateLimitRef, { lastPlaceTime: now });
    return true;
  });
}

ff.cloudEvent("pixelWorker", async (cloudEvent: CloudEvent<PubSubData>) => {
  const rawData = cloudEvent.data?.message?.data;
  if (!rawData) {
    console.error("No data in Pub/Sub message");
    return;
  }

  const event: PixelEvent = JSON.parse(
    Buffer.from(rawData, "base64").toString(),
  );

  if (event.type !== "PIXEL_DRAW") {
    console.log(`Ignoring event type: ${event.type}`);
    return;
  }

  const { x, y, color } = event.data;

  // Validate input
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof color !== "string"
  ) {
    console.error("Invalid pixel data", event.data);
    return;
  }

  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) {
    console.error("Invalid color format", color);
    return;
  }

  // Check session is active
  const sessionDoc = await db.collection("sessions").doc("current").get();
  if (!sessionDoc.exists || sessionDoc.data()?.status !== "active") {
    console.log("Session is not active, ignoring pixel draw");
    return;
  }

  // discord-worker already claimed the slot for /draw; only enforce here
  // for other sources (e.g. web) to avoid double-claim rejection.
  if (event.source !== "discord") {
    const allowed = await checkCooldown(event.userId);
    if (!allowed) {
      console.log(`Cooldown active for user ${event.userId}`);
      return;
    }
  }

  // Write pixel to Firestore (chunked storage for infinite canvas)
  const chunkId = getChunkId(x, y);
  const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const localY = ((y % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const pixelKey = `${localX}_${localY}`;

  const chunkRef = db.collection("chunks").doc(chunkId);
  await chunkRef.set(
    {
      [`pixels.${pixelKey}`]: {
        color,
        userId: event.userId,
        username: event.username,
        updatedAt: event.timestamp,
      },
      lastModified: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  console.log(
    `Pixel drawn at (${x}, ${y}) with color ${color} by ${event.username}`,
  );
});
