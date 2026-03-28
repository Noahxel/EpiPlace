import { useState, useCallback } from "react";
import PixiCanvas from "../components/PixiCanvas";
import ColorPicker from "../components/ColorPicker";
import Toolbar from "../components/Toolbar";
import PixelInfo from "../components/PixelInfo";
import { useCanvas } from "../hooks/useCanvas";
import { useAuth } from "../contexts/AuthContext";
import { drawPixel } from "../services/api";

export default function CanvasPage() {
  const { user } = useAuth();
  const { pixels, session, setLocalPixel } = useCanvas(3000);
  const [selectedColor, setSelectedColor] = useState("#E50000");
  const [hoveredPixel, setHoveredPixel] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [selectedPixel, setSelectedPixel] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const handlePixelClick = useCallback(
    async (x: number, y: number) => {
      if (!user) return;
      if (session.status !== "active") return;

      // Optimistic update
      setLocalPixel(x, y, selectedColor, user.id, user.username);
      setSelectedPixel({ x, y });

      try {
        await drawPixel(x, y, selectedColor);
      } catch (err) {
        console.error("Failed to draw pixel:", err);
      }
    },
    [user, session.status, selectedColor, setLocalPixel],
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
      <Toolbar session={session} hoveredPixel={hoveredPixel} />

      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <PixiCanvas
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

        {/* Right sidebar: pixel info */}
        {selectedPixel && (
          <div
            style={{
              position: "absolute",
              right: 12,
              top: 12,
              zIndex: 10,
            }}
          >
            <PixelInfo x={selectedPixel.x} y={selectedPixel.y} />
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
    </div>
  );
}
