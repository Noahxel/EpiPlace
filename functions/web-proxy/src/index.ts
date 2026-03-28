import * as ff from "@google-cloud/functions-framework";
import { PubSub } from "@google-cloud/pubsub";

const pubsub = new PubSub();
const TOPIC_NAME = process.env.PUBSUB_TOPIC || "web-events";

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
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res
      .status(401)
      .json({ success: false, error: "Missing or invalid authorization" });
    return;
  }

  const token = authHeader.substring(7);

  // TODO: Validate token against stored sessions/Discord OAuth
  // For now, decode the user info from the request body
  const { type, userId, username, data } = req.body;

  if (!type || !userId) {
    res
      .status(400)
      .json({ success: false, error: "Missing required fields: type, userId" });
    return;
  }

  const event = {
    type,
    source: "web" as const,
    userId,
    username: username || "web-user",
    timestamp: new Date().toISOString(),
    data: data || {},
    authToken: token,
  };

  // Publish to Pub/Sub
  const topic = pubsub.topic(TOPIC_NAME);
  await topic.publishMessage({
    data: Buffer.from(JSON.stringify(event)),
    attributes: { eventType: type },
  });

  res.status(202).json({ success: true, data: { message: "Event accepted" } });
});
