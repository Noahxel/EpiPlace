import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import { PubSub } from "@google-cloud/pubsub";

const db = new Firestore();
const pubsub = new PubSub();
const TOPIC_NAME = process.env.PUBSUB_TOPIC || "web-events";
const COOLDOWN_MS = 3_000;

ff.http("webProxy", async (req, res) => {
  // CORS headers
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ success: false, error: "Method Not Allowed" });
    return;
  }

  // Extract and validate auth token
  // API Gateway replaces Authorization with its own JWT; original is in X-Forwarded-Authorization
  const authHeader = (req.headers["x-forwarded-authorization"] ||
    req.headers.authorization) as string | undefined;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res
      .status(401)
      .json({ success: false, error: "Missing or invalid authorization" });
    return;
  }

  const token = authHeader.substring(7);

  // Validate token against Firestore session
  const sessionDoc = await db.collection("user_sessions").doc(token).get();
  if (!sessionDoc.exists) {
    res.status(401).json({ success: false, error: "Invalid session" });
    return;
  }

  const session = sessionDoc.data()!;
  if (new Date(session.expiresAt) < new Date()) {
    res.status(401).json({ success: false, error: "Session expired" });
    return;
  }

  // Use trusted session data, not user-supplied body values
  const { type, data } = req.body;

  if (!type) {
    res
      .status(400)
      .json({ success: false, error: "Missing required field: type" });
    return;
  }

  // Check cooldown before publishing (early rejection with feedback)
  if (type === "PIXEL_DRAW") {
    const now = Date.now();
    const rateLimitRef = db.collection("rate_limits").doc(session.userId);
    const rlDoc = await rateLimitRef.get();

    if (rlDoc.exists) {
      const elapsed = now - (rlDoc.data()!.lastPlaceTime as number);
      if (elapsed < COOLDOWN_MS) {
        const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
        res.status(429).json({
          success: false,
          error: `Cooldown active. Wait ${waitSec}s`,
        });
        return;
      }
    }
  }

  const event = {
    type,
    source: "web" as const,
    userId: session.userId,
    username: session.username,
    timestamp: new Date().toISOString(),
    data: data || {},
  };

  // Publish to Pub/Sub
  const topic = pubsub.topic(TOPIC_NAME);
  await topic.publishMessage({
    data: Buffer.from(JSON.stringify(event)),
    attributes: { eventType: type },
  });

  res.status(202).json({ success: true, data: { message: "Event accepted" } });
});
