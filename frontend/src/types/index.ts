export interface Pixel {
  color: string;
  userId: string;
  username: string;
  updatedAt: string;
}

export interface ChunkPixels {
  [localKey: string]: Pixel;
}

export interface CanvasData {
  [chunkId: string]: ChunkPixels;
}

export interface User {
  id: string;
  username: string;
  avatar: string;
}

export interface AuthData {
  token: string;
  user: User;
}

export interface Session {
  status: "active" | "paused" | "stopped";
  createdAt?: string;
  updatedAt?: string;
}

export interface RateLimitInfo {
  remaining: number;
  resetIn: number;
  max: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export const CHUNK_SIZE = 64;

export const COLOR_PALETTE = [
  "#FFFFFF",
  "#E4E4E4",
  "#888888",
  "#222222",
  "#FFA7D1",
  "#E50000",
  "#E59500",
  "#A06A42",
  "#E5D900",
  "#94E044",
  "#02BE01",
  "#00D3DD",
  "#0083C7",
  "#0000EA",
  "#CF6EE4",
  "#820080",
] as const;
