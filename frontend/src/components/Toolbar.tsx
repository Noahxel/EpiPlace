import { useEffect, useState, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import type { Session } from "../types";

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_MS = 60_000;

interface ToolbarProps {
  session: Session;
  hoveredPixel: { x: number; y: number } | null;
  placeTimes: React.RefObject<number[]>;
}

export default function Toolbar({
  session,
  hoveredPixel,
  placeTimes,
}: ToolbarProps) {
  const { user, logout } = useAuth();
  const [remaining, setRemaining] = useState(RATE_LIMIT_MAX);
  const [resetIn, setResetIn] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Recalculate remaining every second from placeTimes
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const times = placeTimes.current.filter(
        (t) => now - t < RATE_LIMIT_WINDOW_MS,
      );
      placeTimes.current = times;
      const rem = Math.max(0, RATE_LIMIT_MAX - times.length);
      setRemaining(rem);
      if (rem === 0 && times.length > 0) {
        const oldest = times[0];
        setResetIn(Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
      } else {
        setResetIn(0);
      }
    };
    tick();
    tickRef.current = setInterval(tick, 1000);
    return () => clearInterval(tickRef.current);
  }, [placeTimes]);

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
              background: remaining === 0 ? "#6a2d2d" : "#1a1a2e",
              color: remaining === 0 ? "#ff6b6b" : "#aaa",
            }}
            title={`Rate limit: ${remaining}/${RATE_LIMIT_MAX} pixels`}
          >
            🎨 {remaining}/{RATE_LIMIT_MAX}
            {resetIn > 0 && remaining === 0 && ` (${resetIn}s)`}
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
