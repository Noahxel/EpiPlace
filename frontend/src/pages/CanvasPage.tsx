import { useState, useCallback, useRef } from "react";
import PixiCanvas from "../components/PixiCanvas";
import type { PixiCanvasHandle } from "../components/PixiCanvas";
import ColorPicker from "../components/ColorPicker";
import Toolbar from "../components/Toolbar";
import Teleporter from "../components/Teleporter";
import { useToast, ToastContainer } from "../components/Toast";
import { useCanvas } from "../hooks/useCanvas";
import { useAuth } from "../contexts/AuthContext";
import { drawPixel } from "../services/api";

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

export default function CanvasPage() {
  const { user } = useAuth();
  const { pixels, session, setLocalPixel } = useCanvas(3000);
  const [selectedColor, setSelectedColor] = useState("#E50000");
  const [hoveredPixel, setHoveredPixel] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const canvasRef = useRef<PixiCanvasHandle>(null);
  const { toasts, showToast } = useToast();

  // Client-side rate limit tracking (persisted across refresh)
  const placeTimes = useRef<number[]>(
    (() => {
      try {
        const stored = JSON.parse(
          localStorage.getItem("epiplace_placeTimes") || "[]",
        );
        const now = Date.now();
        return stored.filter((t: number) => now - t < RATE_LIMIT_WINDOW_MS);
      } catch {
        return [];
      }
    })(),
  );

  const savePlaceTimes = () => {
    localStorage.setItem(
      "epiplace_placeTimes",
      JSON.stringify(placeTimes.current),
    );
  };

  const handlePixelClick = useCallback(
    async (x: number, y: number) => {
      if (!user) return;
      if (session.status !== "active") return;

      // Client-side rate limit check
      const now = Date.now();
      placeTimes.current = placeTimes.current.filter(
        (t) => now - t < RATE_LIMIT_WINDOW_MS,
      );
      if (placeTimes.current.length >= RATE_LIMIT_MAX) {
        const oldest = placeTimes.current[0];
        const waitSec = Math.ceil(
          (RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000,
        );
        showToast(`⏳ Rate limit! Wait ${waitSec}s before placing a pixel.`);
        return;
      }
      placeTimes.current.push(now);
      savePlaceTimes();

      // Optimistic update
      setLocalPixel(x, y, selectedColor, user.id, user.username);

      try {
        await drawPixel(x, y, selectedColor);
      } catch (err) {
        console.error("Failed to draw pixel:", err);
      }
    },
    [user, session.status, selectedColor, setLocalPixel, showToast],
  );

  const handlePixelHover = useCallback((x: number, y: number) => {
    setHoveredPixel({ x, y });
  }, []);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        background: "#0a0a1a",
      }}
    >
      <Toolbar
        session={session}
        hoveredPixel={hoveredPixel}
        placeTimes={placeTimes}
      />

      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <PixiCanvas
          ref={canvasRef}
          pixels={pixels}
          selectedColor={selectedColor}
          onPixelClick={handlePixelClick}
          onPixelHover={handlePixelHover}
        />

        {/* Left sidebar: color picker */}
        <div
          style={{
            position: "absolute",
            left: 12,
            top: 12,
            zIndex: 10,
          }}
        >
          <ColorPicker selected={selectedColor} onSelect={setSelectedColor} />
        </div>

        {/* Teleporter - bottom left */}
        <div
          style={{
            position: "absolute",
            left: 12,
            bottom: 12,
            zIndex: 10,
          }}
        >
          <Teleporter
            onTeleport={(x, y) => canvasRef.current?.teleportTo(x, y)}
          />
        </div>

        {/* Right sidebar: pixel info on hover */}
        {hoveredPixel && pixels.has(`${hoveredPixel.x},${hoveredPixel.y}`) && (
          <div
            style={{
              position: "absolute",
              right: 12,
              top: 12,
              zIndex: 10,
            }}
          >
            {(() => {
              const p = pixels.get(`${hoveredPixel.x},${hoveredPixel.y}`)!;
              return (
                <div
                  style={{
                    background: "#1a1a2e",
                    color: "#fff",
                    padding: 12,
                    borderRadius: 8,
                    fontSize: 13,
                    fontFamily: "monospace",
                    minWidth: 200,
                  }}
                >
                  <div style={{ fontWeight: "bold", marginBottom: 8 }}>
                    Pixel ({hoveredPixel.x}, {hoveredPixel.y})
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 4,
                    }}
                  >
                    <span>Color:</span>
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        backgroundColor: p.color,
                        border: "1px solid #555",
                        borderRadius: 3,
                      }}
                    />
                    <span style={{ color: "#aaa" }}>{p.color}</span>
                  </div>
                  <div>
                    Author:{" "}
                    <span style={{ color: "#4488ff" }}>{p.username}</span>
                  </div>
                  <div style={{ color: "#888", fontSize: 11, marginTop: 4 }}>
                    {new Date(p.updatedAt).toLocaleString()}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Session status overlay */}
        {session.status !== "active" && (
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              background: "rgba(0,0,0,0.8)",
              color: "#fff",
              padding: "20px 40px",
              borderRadius: 12,
              fontSize: 20,
              fontWeight: "bold",
              zIndex: 20,
              pointerEvents: "none",
            }}
          >
            {session.status === "paused"
              ? "⏸️ Canvas is paused"
              : "⏹️ No active session"}
          </div>
        )}
      </div>
      <ToastContainer toasts={toasts} />
    </div>
  );
}
