import * as ff from "@google-cloud/functions-framework";
import { Firestore } from "@google-cloud/firestore";
import crypto from "node:crypto";

const db = new Firestore();
const DISCORD_API_BASE = "https://discord.com/api/v10";
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || "";
const REDIRECT_URI = process.env.REDIRECT_URI || "";
const FRONTEND_URL = (process.env.FRONTEND_URL || "").replace(/\/+$/, "");

ff.http("authHandler", async (req, res) => {
  // CORS
  res.set("Access-Control-Allow-Origin", FRONTEND_URL || "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.set("Access-Control-Allow-Credentials", "true");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  const path = req.path || "/";

  // GET /login - Redirect to Discord OAuth2
  if (path === "/login" && req.method === "GET") {
    const params = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "identify",
    });
    res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
    return;
  }

  // POST /callback - Exchange code for token
  if (path === "/callback" && req.method === "POST") {
    const { code } = req.body;
    if (!code) {
      res.status(400).json({ success: false, error: "Missing code" });
      return;
    }

    // Exchange code for Discord access token
    const tokenResponse = await fetch(`${DISCORD_API_BASE}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
      }),
    });

    if (!tokenResponse.ok) {
      res
        .status(401)
        .json({ success: false, error: "Failed to exchange code" });
      return;
    }

    const tokenData = (await tokenResponse.json()) as { access_token: string };

    // Get Discord user info
    const userResponse = await fetch(`${DISCORD_API_BASE}/users/@me`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userResponse.ok) {
      res
        .status(401)
        .json({ success: false, error: "Failed to get user info" });
      return;
    }

    const discordUser = (await userResponse.json()) as {
      id: string;
      username: string;
      avatar: string;
    };

    // Generate session token
    const sessionToken = crypto.randomBytes(32).toString("hex");

    // Store session in Firestore
    await db
      .collection("user_sessions")
      .doc(sessionToken)
      .set({
        userId: discordUser.id,
        username: discordUser.username,
        avatar: discordUser.avatar,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
      });

    res.status(200).json({
      success: true,
      data: {
        token: sessionToken,
        user: {
          id: discordUser.id,
          username: discordUser.username,
          avatar: discordUser.avatar,
        },
      },
    });
    return;
  }

  // GET /me - Validate session and return user info
  if (path === "/me" && req.method === "GET") {
    // API Gateway replaces Authorization with its own JWT; original is in X-Forwarded-Authorization
    const authHeader = (req.headers["x-forwarded-authorization"] ||
      req.headers.authorization) as string | undefined;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ success: false, error: "Missing authorization" });
      return;
    }

    const token = authHeader.substring(7);
    const sessionDoc = await db.collection("user_sessions").doc(token).get();

    if (!sessionDoc.exists) {
      res.status(401).json({ success: false, error: "Invalid session" });
      return;
    }

    const session = sessionDoc.data()!;
    if (new Date(session.expiresAt) < new Date()) {
      await sessionDoc.ref.delete();
      res.status(401).json({ success: false, error: "Session expired" });
      return;
    }

    res.status(200).json({
      success: true,
      data: {
        id: session.userId,
        username: session.username,
        avatar: session.avatar,
      },
    });
    return;
  }

  res.status(404).json({ success: false, error: "Not found" });
});
