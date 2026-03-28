// Pixel data model
export interface Pixel {
  x: number;
  y: number;
  color: string; // hex color e.g. "#FF0000"
  userId: string;
  username: string;
  updatedAt: string; // ISO 8601
}

// Canvas session state
export type SessionStatus = "active" | "paused" | "stopped";

export interface Session {
  id: string;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
}

// Rate limiting
export interface RateLimitEntry {
  userId: string;
  pixelCount: number;
  windowStart: string; // ISO 8601
}

// Pub/Sub event types
export type EventType =
  | "PIXEL_DRAW"
  | "CANVAS_GET"
  | "SESSION_START"
  | "SESSION_PAUSE"
  | "SESSION_RESET"
  | "SNAPSHOT";

export interface PubSubEvent {
  type: EventType;
  source: "discord" | "web";
  userId: string;
  username: string;
  timestamp: string;
  data: Record<string, unknown>;
  // Discord-specific fields for deferred responses
  interactionToken?: string;
  applicationId?: string;
}

// Discord interaction types
export const DISCORD_INTERACTION_TYPE = {
  PING: 1,
  APPLICATION_COMMAND: 2,
  MESSAGE_COMPONENT: 3,
} as const;

export const DISCORD_INTERACTION_RESPONSE_TYPE = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
  DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE: 5,
  DEFERRED_UPDATE_MESSAGE: 6,
  UPDATE_MESSAGE: 7,
} as const;

// API response types
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

// Canvas chunk for efficient storage (supports infinite canvas)
export const CHUNK_SIZE = 64;

export interface ChunkCoord {
  chunkX: number;
  chunkY: number;
}

export function getChunkCoord(x: number, y: number): ChunkCoord {
  return {
    chunkX: Math.floor(x / CHUNK_SIZE),
    chunkY: Math.floor(y / CHUNK_SIZE),
  };
}

export function getChunkId(chunkX: number, chunkY: number): string {
  return `chunk_${chunkX}_${chunkY}`;
}

// Rate limit config
export const RATE_LIMIT = {
  MAX_PIXELS_PER_WINDOW: 20,
  WINDOW_MS: 60_000, // 1 minute
} as const;

// Color palette (16 colors like r/place)
export const COLOR_PALETTE = [
  "#FFFFFF", // white
  "#E4E4E4", // light grey
  "#888888", // grey
  "#222222", // dark grey
  "#FFA7D1", // pink
  "#E50000", // red
  "#E59500", // orange
  "#A06A42", // brown
  "#E5D900", // yellow
  "#94E044", // lime
  "#02BE01", // green
  "#00D3DD", // cyan
  "#0083C7", // blue
  "#0000EA", // dark blue
  "#CF6EE4", // purple
  "#820080", // dark purple
] as const;
