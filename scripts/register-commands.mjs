#!/usr/bin/env node

/**
 * Register Discord slash commands for EpiPlace bot.
 * Usage: node scripts/register-commands.mjs
 * Reads DISCORD_APP_ID and DISCORD_BOT_TOKEN from .env file or environment.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Load .env file from project root
const __dirname = dirname(fileURLToPath(import.meta.url));
try {
  const envFile = readFileSync(resolve(__dirname, "../.env"), "utf-8");
  for (const line of envFile.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx);
    const val = trimmed.slice(idx + 1);
    if (!process.env[key]) process.env[key] = val;
  }
} catch {}

const APP_ID = process.env.DISCORD_APP_ID;
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;

if (!APP_ID || !BOT_TOKEN) {
  console.error(
    "Set DISCORD_APP_ID and DISCORD_BOT_TOKEN environment variables",
  );
  process.exit(1);
}

const commands = [
  {
    name: "draw",
    description: "Draw a pixel on the canvas",
    options: [
      { name: "x", description: "X coordinate", type: 4, required: true },
      { name: "y", description: "Y coordinate", type: 4, required: true },
      {
        name: "color",
        description: "Hex color (e.g. #FF0000)",
        type: 3,
        required: true,
      },
    ],
  },
  {
    name: "canvas",
    description: "Get info about the current canvas",
  },
  {
    name: "session",
    description: "Manage game session (admin only)",
    options: [
      {
        name: "action",
        description: "Action to perform",
        type: 3,
        required: true,
        choices: [
          { name: "Start", value: "start" },
          { name: "Pause", value: "pause" },
          { name: "Reset", value: "reset" },
        ],
      },
    ],
  },
  {
    name: "snapshot",
    description: "Take a snapshot of the current canvas",
  },
];

const url = `https://discord.com/api/v10/applications/${APP_ID}/commands`;

const res = await fetch(url, {
  method: "PUT",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bot ${BOT_TOKEN}`,
  },
  body: JSON.stringify(commands),
});

if (res.ok) {
  console.log("Commands registered successfully!");
  console.log(await res.json());
} else {
  console.error("Failed to register commands:", res.status);
  console.error(await res.text());
}
