import type {
  ApiResponse,
  AuthData,
  CanvasData,
  Pixel,
  Session,
  User,
} from "../types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  const token = localStorage.getItem("auth_token");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  return res.json() as Promise<ApiResponse<T>>;
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export function getLoginUrl(): string {
  return `${API_BASE}/auth/login`;
}

export async function exchangeCode(
  code: string,
): Promise<ApiResponse<AuthData>> {
  return request<AuthData>("/auth/callback", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function getMe(): Promise<ApiResponse<User>> {
  return request<User>("/auth/me");
}

// ─── Canvas ──────────────────────────────────────────────────────────────────

export async function getCanvas(): Promise<ApiResponse<CanvasData>> {
  return request<CanvasData>("/canvas");
}

export async function getChunks(
  ids: string[],
): Promise<ApiResponse<CanvasData>> {
  return request<CanvasData>(`/canvas/chunks?ids=${ids.join(",")}`);
}

export async function getPixelInfo(
  x: number,
  y: number,
): Promise<ApiResponse<Pixel | null>> {
  return request<Pixel | null>(`/canvas/pixel?x=${x}&y=${y}`);
}

export async function getSession(): Promise<ApiResponse<Session>> {
  return request<Session>("/canvas/session");
}

// ─── Draw ────────────────────────────────────────────────────────────────────

export async function drawPixel(
  x: number,
  y: number,
  color: string,
): Promise<ApiResponse<{ message: string }>> {
  return request<{ message: string }>("/draw", {
    method: "POST",
    body: JSON.stringify({
      type: "PIXEL_DRAW",
      userId: localStorage.getItem("user_id") || "",
      username: localStorage.getItem("username") || "",
      data: { x, y, color },
    }),
  });
}
