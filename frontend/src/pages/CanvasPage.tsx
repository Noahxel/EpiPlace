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

const COOLDOWN_MS = 3_000;

export default function CanvasPage() {
  const { user } = useAuth();
  const { pixels, session, setLocalPixel, removeLocalPixel } = useCanvas(3000);
  const [selectedColor, setSelectedColor] = useState("#E50000");
  const [hoveredPixel, setHoveredPixel] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const canvasRef = useRef<PixiCanvasHandle>(null);
  const { toasts, showToast } = useToast();

  // Client-side cooldown tracking (persisted across refresh)
  const lastPlaceTime = useRef<number>(
    (() => {
      try {
        return parseInt(localStorage.getItem("epiplace_lastPlace") || "0", 10);
      } catch {
        return 0;
      }
    })(),
  );

  const handlePixelClick = useCallback(
    async (x: number, y: number) => {
      if (!user) return;
      if (session.status !== "active") return;

      // Client-side cooldown check
      const now = Date.now();
      const elapsed = now - lastPlaceTime.current;
      if (elapsed < COOLDOWN_MS) {
        const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
        showToast(`⏳ Cooldown! Wait ${waitSec}s before placing a pixel.`);
        return;
      }
      lastPlaceTime.current = now;
      localStorage.setItem("epiplace_lastPlace", String(now));

      // Optimistic update
      setLocalPixel(x, y, selectedColor, user.id, user.username);

      try {
        await drawPixel(x, y, selectedColor);
      } catch (err: any) {
        // Revert optimistic pixel on rate limit or error
        removeLocalPixel(x, y);
        // Reset cooldown so user can retry immediately
        lastPlaceTime.current = 0;
        localStorage.setItem("epiplace_lastPlace", "0");
        if (err?.status === 429) {
          showToast(`⏳ ${err.message}`);
        } else {
          console.error("Failed to draw pixel:", err);
        }
      }
    },
    [
      user,
      session.status,
      selectedColor,
      setLocalPixel,
      removeLocalPixel,
      showToast,
    ],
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
        lastPlaceTime={lastPlaceTime}
        cooldownMs={COOLDOWN_MS}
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
