import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasData, Pixel, Session } from "../types";
import { getCanvas, getSession } from "../services/api";
import { CHUNK_SIZE } from "../types";

export interface CanvasPixel extends Pixel {
  x: number;
  y: number;
}

export function useCanvas(pollIntervalMs = 3000) {
  const [pixels, setPixels] = useState<Map<string, CanvasPixel>>(new Map());
  const [session, setSession] = useState<Session>({ status: "stopped" });
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);
  // Track locally placed pixels with timestamps so poll doesn't overwrite them
  const localPixelsRef = useRef<
    Map<string, { pixel: CanvasPixel; placedAt: number }>
  >(new Map());

  const parseCanvasData = useCallback(
    (data: CanvasData): Map<string, CanvasPixel> => {
      const map = new Map<string, CanvasPixel>();
      for (const [chunkId, chunkPixels] of Object.entries(data)) {
        const parts = chunkId.split("_");
        const chunkX = parseInt(parts[1]);
        const chunkY = parseInt(parts[2]);
        for (const [localKey, pixel] of Object.entries(chunkPixels)) {
          const [lx, ly] = localKey.split("_").map(Number);
          const x = chunkX * CHUNK_SIZE + lx;
          const y = chunkY * CHUNK_SIZE + ly;
          map.set(`${x},${y}`, { ...pixel, x, y });
        }
      }
      return map;
    },
    [],
  );

  const fetchCanvas = useCallback(async () => {
    try {
      const [canvasRes, sessionRes] = await Promise.all([
        getCanvas(),
        getSession(),
      ]);
      if (canvasRes.success && canvasRes.data) {
        const serverPixels = parseCanvasData(canvasRes.data);
        // Merge: keep local optimistic pixels for 10s grace period
        const now = Date.now();
        const local = localPixelsRef.current;
        // Clean expired local entries
        for (const [key, entry] of local) {
          if (now - entry.placedAt > 10_000) {
            local.delete(key);
          }
        }
        // Overlay local pixels onto server data
        for (const [key, entry] of local) {
          serverPixels.set(key, entry.pixel);
        }
        setPixels(serverPixels);
      }
      if (sessionRes.success && sessionRes.data) {
        setSession(sessionRes.data);
      }
    } catch (err) {
      console.error("Failed to fetch canvas:", err);
    } finally {
      setLoading(false);
    }
  }, [parseCanvasData]);

  // Optimistic local update when user draws
  const setLocalPixel = useCallback(
    (x: number, y: number, color: string, userId: string, username: string) => {
      const key = `${x},${y}`;
      const pixel: CanvasPixel = {
        x,
        y,
        color,
        userId,
        username,
        updatedAt: new Date().toISOString(),
      };
      // Store in local overlay so poll doesn't erase it
      localPixelsRef.current.set(key, { pixel, placedAt: Date.now() });
      setPixels((prev) => {
        const next = new Map(prev);
        next.set(key, pixel);
        return next;
      });
    },
    [],
  );

  // Revert an optimistic pixel (e.g. when server rejects it)
  const removeLocalPixel = useCallback((x: number, y: number) => {
    const key = `${x},${y}`;
    localPixelsRef.current.delete(key);
    setPixels((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  }, []);

  useEffect(() => {
    fetchCanvas();
    intervalRef.current = setInterval(fetchCanvas, pollIntervalMs);
    return () => clearInterval(intervalRef.current);
  }, [fetchCanvas, pollIntervalMs]);

  return {
    pixels,
    session,
    loading,
    fetchCanvas,
    setLocalPixel,
    removeLocalPixel,
  };
}
