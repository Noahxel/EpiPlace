import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import type { Request } from "@google-cloud/functions-framework";

const db = new Firestore();
const CHUNK_SIZE = 64;

async function validateSession(
  req: Request,
): Promise<{ userId: string; username: string } | null> {
  const authHeader = (req.headers["x-forwarded-authorization"] ||
    req.headers.authorization) as string | undefined;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.substring(7);
  const sessionDoc = await db.collection("user_sessions").doc(token).get();
  if (!sessionDoc.exists) return null;
  const session = sessionDoc.data()!;
  if (new Date(session.expiresAt) < new Date()) return null;
  return { userId: session.userId, username: session.username };
}

ff.http("canvasReader", async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "GET") {
    res.status(405).json({ success: false, error: "Method Not Allowed" });
    return;
  }

  const session = await validateSession(req);
  if (!session) {
    res.status(401).json({ success: false, error: "Unauthorized" });
    return;
  }

  try {
    const path = req.path || "/";

    // GET /session - Get current session state
    if (path === "/session") {
      const sessionDoc = await db.collection("sessions").doc("current").get();
      res.status(200).json({
        success: true,
        data: sessionDoc.exists ? sessionDoc.data() : { status: "stopped" },
      });
      return;
    }

    // GET /ratelimit - Get rate limit status for authenticated user
    if (path === "/ratelimit") {
      const COOLDOWN_MS = 3_000;
      const now = Date.now();

      const rateLimitRef = db.collection("rate_limits").doc(session.userId);
      const doc = await rateLimitRef.get();

      if (!doc.exists) {
        res.status(200).json({
          success: true,
          data: { cooldownMs: COOLDOWN_MS, remainingMs: 0 },
        });
        return;
      }

      const data = doc.data()!;
      const elapsed = now - (data.lastPlaceTime as number);
      const remainingMs = Math.max(0, COOLDOWN_MS - elapsed);

      res.status(200).json({
        success: true,
        data: { cooldownMs: COOLDOWN_MS, remainingMs },
      });
      return;
    }

    // GET /pixel?x=N&y=N - Get single pixel info
    if (path === "/pixel") {
      const x = parseInt(req.query.x as string);
      const y = parseInt(req.query.y as string);

      if (isNaN(x) || isNaN(y)) {
        res
          .status(400)
          .json({ success: false, error: "Invalid x or y parameter" });
        return;
      }

      const chunkX = Math.floor(x / CHUNK_SIZE);
      const chunkY = Math.floor(y / CHUNK_SIZE);
      const chunkId = `chunk_${chunkX}_${chunkY}`;
      const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const localY = ((y % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

      const chunkDoc = await db.collection("chunks").doc(chunkId).get();
      const raw = chunkDoc.data() || {};
      const pixel = raw[`pixels.${localX}_${localY}`] || null;

      res.status(200).json({ success: true, data: pixel });
      return;
    }

    // GET /chunks?ids=chunk_0_0,chunk_1_0 - Get specific chunks
    if (path === "/chunks") {
      const ids = (req.query.ids as string)?.split(",").slice(0, 50);
      if (!ids || ids.length === 0) {
        res
          .status(400)
          .json({ success: false, error: "Missing ids parameter" });
        return;
      }

      const chunks: Record<string, unknown> = {};
      const refs = ids.map((id) => db.collection("chunks").doc(id));
      const docs = await db.getAll(...refs);

      docs.forEach((doc) => {
        if (doc.exists) {
          const raw = doc.data()!;
          const pixels: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(raw)) {
            if (key.startsWith("pixels.")) {
              pixels[key.substring(7)] = value;
            }
          }
          chunks[doc.id] = pixels;
        }
      });

      res.status(200).json({ success: true, data: chunks });
      return;
    }

    // GET /changes?since=ISO8601 - Get chunks modified since timestamp (incremental updates)
    if (path === "/changes") {
      const since = req.query.since as string;
      if (!since) {
        res
          .status(400)
          .json({ success: false, error: "Missing 'since' parameter" });
        return;
      }
      const sinceDate = new Date(since);
      if (isNaN(sinceDate.getTime())) {
        res
          .status(400)
          .json({ success: false, error: "Invalid 'since' timestamp" });
        return;
      }

      const snapshot = await db
        .collection("chunks")
        .where("lastModified", ">", sinceDate)
        .get();

      const changedChunks: Record<string, unknown> = {};
      snapshot.forEach((doc) => {
        const raw = doc.data();
        const pixels: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(raw)) {
          if (key.startsWith("pixels.")) {
            pixels[key.substring(7)] = value;
          }
        }
        changedChunks[doc.id] = pixels;
      });

      res.status(200).json({ success: true, data: changedChunks });
      return;
    }

    // GET / - Get all chunks (initial canvas load)
    const chunksSnapshot = await db.collection("chunks").get();
    const allPixels: Record<string, unknown> = {};

    chunksSnapshot.forEach((doc) => {
      const raw = doc.data();
      const pixels: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(raw)) {
        if (key.startsWith("pixels.")) {
          pixels[key.substring(7)] = value;
        }
      }
      allPixels[doc.id] = pixels;
    });

    res.status(200).json({ success: true, data: allPixels });
  } catch (error) {
    console.error("Error reading canvas:", error);
    res.status(500).json({ success: false, error: "Internal server error" });
  }
});
