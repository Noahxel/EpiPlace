import * as ff from "@google-cloud/functions-framework";
import { Firestore, FieldValue } from "@google-cloud/firestore";
import type { CloudEvent } from "@google-cloud/functions-framework";

const db = new Firestore();
const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;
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

async function checkRateLimit(userId: string): Promise<boolean> {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  const rateLimitRef = db.collection("rate_limits").doc(userId);
  const doc = await rateLimitRef.get();

  if (!doc.exists) {
    await rateLimitRef.set({ count: 1, windowStart: now });
    return true;
  }

  const data = doc.data()!;
  if (data.windowStart < windowStart) {
    // Window expired, reset
    await rateLimitRef.set({ count: 1, windowStart: now });
    return true;
  }

  if (data.count >= RATE_LIMIT_MAX) {
    return false;
  }

  await rateLimitRef.update({ count: FieldValue.increment(1) });
  return true;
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

  // Check rate limit
  const allowed = await checkRateLimit(event.userId);
  if (!allowed) {
    console.log(`Rate limit exceeded for user ${event.userId}`);
    return;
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
    },
    { merge: true },
  );

  console.log(
    `Pixel drawn at (${x}, ${y}) with color ${color} by ${event.username}`,
  );
});
