import * as ff from "@google-cloud/functions-framework";
import { PubSub } from "@google-cloud/pubsub";
import nacl from "tweetnacl";

const pubsub = new PubSub();
const TOPIC_NAME = process.env.PUBSUB_TOPIC || "discord-events";
const DISCORD_PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || "";

function verifyDiscordSignature(
  body: string,
  signature: string,
  timestamp: string,
): boolean {
  const message = Buffer.from(timestamp + body);
  const sig = Buffer.from(signature, "hex");
  const key = Buffer.from(DISCORD_PUBLIC_KEY, "hex");
  return nacl.sign.detached.verify(message, sig, key);
}

ff.http("discordProxy", async (req, res) => {
  // Only accept POST
  if (req.method !== "POST") {
    res.status(405).send("Method Not Allowed");
    return;
  }

  const signature = req.headers["x-signature-ed25519"] as string;
  const timestamp = req.headers["x-signature-timestamp"] as string;
  const rawBody = JSON.stringify(req.body);

  // Verify Discord signature
  if (
    !signature ||
    !timestamp ||
    !verifyDiscordSignature(rawBody, signature, timestamp)
  ) {
    res.status(401).send("Invalid request signature");
    return;
  }

  const interaction = req.body;

  // Handle PING (type 1) - Discord verification
  if (interaction.type === 1) {
    res.status(200).json({ type: 1 });
    return;
  }

  // Handle APPLICATION_COMMAND (type 2) - Acknowledge and publish to Pub/Sub
  if (interaction.type === 2) {
    const userId =
      interaction.member?.user?.id || interaction.user?.id || "unknown";
    const username =
      interaction.member?.user?.username ||
      interaction.user?.username ||
      "unknown";

    const event = {
      type: interaction.data.name.toUpperCase().replace(/-/g, "_"),
      source: "discord",
      userId,
      username,
      timestamp: new Date().toISOString(),
      data: {
        commandName: interaction.data.name,
        options: interaction.data.options || [],
        channelId: interaction.channel_id,
        guildId: interaction.guild_id,
        memberPermissions: interaction.member?.permissions ?? null,
      },
      interactionToken: interaction.token,
      applicationId: interaction.application_id,
    };

    // Publish to Pub/Sub
    const topic = pubsub.topic(TOPIC_NAME);
    await topic.publishMessage({
      data: Buffer.from(JSON.stringify(event)),
      attributes: { eventType: event.type },
    });

    // Acknowledge with deferred response (type 5)
    res.status(200).json({ type: 5 });
    return;
  }

  res.status(400).send("Unknown interaction type");
});
