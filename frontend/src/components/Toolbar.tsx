import { useEffect, useState, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import type { Session } from "../types";

interface ToolbarProps {
  session: Session;
  hoveredPixel: { x: number; y: number } | null;
  lastPlaceTime: React.RefObject<number>;
  cooldownMs: number;
}

export default function Toolbar({
  session,
  hoveredPixel,
  lastPlaceTime,
  cooldownMs,
}: ToolbarProps) {
  const { user, logout } = useAuth();
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Recalculate cooldown every 100ms for smooth display
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const elapsed = now - lastPlaceTime.current;
      const left = Math.max(0, cooldownMs - elapsed);
      setCooldownLeft(left);
    };
    tick();
    tickRef.current = setInterval(tick, 100);
    return () => clearInterval(tickRef.current);
  }, [lastPlaceTime, cooldownMs]);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "8px 16px",
        background: "#16213e",
        color: "#fff",
        fontFamily: "monospace",
        fontSize: 14,
        borderBottom: "1px solid #333",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <span style={{ fontSize: 18, fontWeight: "bold" }}>🎨 EpiPlace</span>
        <span
          style={{
            padding: "2px 8px",
            borderRadius: 4,
            fontSize: 12,
            background:
              session.status === "active"
                ? "#2d6a2d"
                : session.status === "paused"
                  ? "#6a5d2d"
                  : "#6a2d2d",
          }}
        >
          {session.status.toUpperCase()}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {hoveredPixel && (
          <span style={{ color: "#aaa" }}>
            ({hoveredPixel.x}, {hoveredPixel.y})
          </span>
        )}
        {user && (
          <span
            style={{
              padding: "2px 8px",
              borderRadius: 4,
              fontSize: 12,
              background: cooldownLeft > 0 ? "#6a2d2d" : "#1a1a2e",
              color: cooldownLeft > 0 ? "#ff6b6b" : "#6bff6b",
            }}
            title={
              cooldownLeft > 0
                ? `Cooldown: ${(cooldownLeft / 1000).toFixed(1)}s`
                : "Ready to place!"
            }
          >
            {cooldownLeft > 0
              ? `⏳ ${(cooldownLeft / 1000).toFixed(1)}s`
              : "🎨 Ready"}
          </span>
        )}
        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span>{user.username}</span>
            <button
              onClick={logout}
              style={{
                background: "#e50000",
                color: "#fff",
                border: "none",
                borderRadius: 4,
                padding: "4px 10px",
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              Logout
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
