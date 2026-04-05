import type {
  ApiResponse,
  AuthData,
  CanvasData,
  Pixel,
  RateLimitInfo,
  Session,
  User,
} from "../types";

const AUTH_URL = import.meta.env.VITE_AUTH_URL || "http://localhost:8080";
const CANVAS_URL = import.meta.env.VITE_CANVAS_URL || "http://localhost:8081";
const WEB_PROXY_URL =
  import.meta.env.VITE_WEB_PROXY_URL || "http://localhost:8082";

async function request<T>(
  url: string,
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

  const res = await fetch(url, { ...options, headers });
  return res.json() as Promise<ApiResponse<T>>;
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export function getLoginUrl(): string {
  return `${AUTH_URL}/login`;
}

export async function exchangeCode(
  code: string,
): Promise<ApiResponse<AuthData>> {
  return request<AuthData>(`${AUTH_URL}/callback`, {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

export async function getMe(): Promise<ApiResponse<User>> {
  return request<User>(`${AUTH_URL}/me`);
}

// ─── Canvas ──────────────────────────────────────────────────────────────────

export async function getCanvas(): Promise<ApiResponse<CanvasData>> {
  return request<CanvasData>(`${CANVAS_URL}/`);
}

export async function getChunks(
  ids: string[],
): Promise<ApiResponse<CanvasData>> {
  return request<CanvasData>(`${CANVAS_URL}/chunks?ids=${ids.join(",")}`);
}

export async function getPixelInfo(
  x: number,
  y: number,
): Promise<ApiResponse<Pixel | null>> {
  return request<Pixel | null>(`${CANVAS_URL}/pixel?x=${x}&y=${y}`);
}

export async function getSession(): Promise<ApiResponse<Session>> {
  return request<Session>(`${CANVAS_URL}/session`);
}

export async function getRateLimit(
  userId: string,
): Promise<ApiResponse<RateLimitInfo>> {
  return request<RateLimitInfo>(
    `${CANVAS_URL}/ratelimit?userId=${encodeURIComponent(userId)}`,
  );
}

// ─── Draw ────────────────────────────────────────────────────────────────────

export async function drawPixel(
  x: number,
  y: number,
  color: string,
): Promise<ApiResponse<{ message: string }>> {
  return request<{ message: string }>(WEB_PROXY_URL, {
    method: "POST",
    body: JSON.stringify({
      type: "PIXEL_DRAW",
      userId: localStorage.getItem("user_id") || "",
      username: localStorage.getItem("username") || "",
      data: { x, y, color },
    }),
  });
}
