import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasData, Pixel, Session } from "../types";
import { getCanvas, getChanges, getSession } from "../services/api";
import { CHUNK_SIZE } from "../types";

export interface CanvasPixel extends Pixel {
  x: number;
  y: number;
}

function maxUpdatedAtMs(pixels: Iterable<CanvasPixel>): number {
  let max = 0;
  for (const p of pixels) {
    const t = new Date(p.updatedAt).getTime();
    if (t > max) max = t;
  }
  return max;
}

export function useCanvas(pollIntervalMs = 3000) {
  const [pixels, setPixels] = useState<Map<string, CanvasPixel>>(new Map());
  const [session, setSession] = useState<Session>({ status: "stopped" });
  const [loading, setLoading] = useState(true);
  const intervalRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const lastPollTimeRef = useRef<string | null>(null);
  const prevSessionStatusRef = useRef<string>("stopped");
  const forceFullReloadRef = useRef<boolean>(false);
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

  const applyLocalOverlay = useCallback(
    (map: Map<string, CanvasPixel>): Map<string, CanvasPixel> => {
      const now = Date.now();
      const local = localPixelsRef.current;
      for (const [key, entry] of local) {
        if (now - entry.placedAt > 10_000) {
          local.delete(key);
        } else {
          map.set(key, entry.pixel);
        }
      }
      return map;
    },
    [],
  );

  const fetchCanvas = useCallback(async () => {
    try {
      const needsFullLoad =
        !lastPollTimeRef.current || forceFullReloadRef.current;
      forceFullReloadRef.current = false;

      const [dataRes, sessionRes] = await Promise.all([
        needsFullLoad
          ? getCanvas()
          : getChanges(lastPollTimeRef.current!),
        getSession(),
      ]);

      if (sessionRes.success && sessionRes.data) {
        const newStatus = sessionRes.data.status;
        // Force full reload when session transitions back to active (after reset)
        if (prevSessionStatusRef.current !== "active" && newStatus === "active") {
          forceFullReloadRef.current = true;
        }
        prevSessionStatusRef.current = newStatus;
        setSession(sessionRes.data);
      }

      if (dataRes.success && dataRes.data) {
        if (needsFullLoad) {
          const serverPixels = parseCanvasData(dataRes.data);
          // Anchor to max server timestamp BEFORE overlay (local pixels have client timestamps)
          const maxT = maxUpdatedAtMs(serverPixels.values());
          lastPollTimeRef.current = new Date(maxT > 0 ? maxT - 2000 : 0).toISOString();
          setPixels(applyLocalOverlay(serverPixels));
        } else if (Object.keys(dataRes.data).length > 0) {
          const changedPixels = parseCanvasData(dataRes.data);
          const maxT = maxUpdatedAtMs(changedPixels.values());
          if (maxT > 0) lastPollTimeRef.current = new Date(maxT - 2000).toISOString();
          setPixels((prev) => {
            const next = new Map(prev);
            for (const [key, pixel] of changedPixels) {
              next.set(key, pixel);
            }
            return applyLocalOverlay(next);
          });
        }
        // Empty incremental response: keep same lastPollTimeRef (no new data to anchor to)
      }
    } catch (err) {
      console.error("Failed to fetch canvas:", err);
    } finally {
      setLoading(false);
    }
  }, [parseCanvasData, applyLocalOverlay]);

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
      localPixelsRef.current.set(key, { pixel, placedAt: Date.now() });
      setPixels((prev) => {
        const next = new Map(prev);
        next.set(key, pixel);
        return next;
      });
    },
    [],
  );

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
