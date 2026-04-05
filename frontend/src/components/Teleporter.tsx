import { useState } from "react";

interface TeleporterProps {
  onTeleport: (x: number, y: number) => void;
}

export default function Teleporter({ onTeleport }: TeleporterProps) {
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const [open, setOpen] = useState(false);

  const handleGo = () => {
    const px = parseInt(x);
    const py = parseInt(y);
    if (isNaN(px) || isNaN(py)) return;
    onTeleport(px, py);
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        style={{
          background: "#1a1a2e",
          color: "#fff",
          border: "1px solid #444",
          borderRadius: 8,
          padding: "8px 14px",
          cursor: "pointer",
          fontSize: 14,
          fontFamily: "monospace",
        }}
        title="Teleport to coordinates"
      >
        🔍 Go to...
      </button>
    );
  }

  return (
    <div
      style={{
        background: "#1a1a2e",
        border: "1px solid #444",
        borderRadius: 8,
        padding: 12,
        display: "flex",
        alignItems: "center",
        gap: 8,
        fontFamily: "monospace",
        fontSize: 13,
      }}
    >
      <label style={{ color: "#aaa" }}>X</label>
      <input
        type="number"
        value={x}
        onChange={(e) => setX(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleGo()}
        style={{
          width: 60,
          background: "#0a0a1a",
          color: "#fff",
          border: "1px solid #555",
          borderRadius: 4,
          padding: "4px 6px",
          fontSize: 13,
          fontFamily: "monospace",
        }}
        placeholder="0"
        autoFocus
      />
      <label style={{ color: "#aaa" }}>Y</label>
      <input
        type="number"
        value={y}
        onChange={(e) => setY(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleGo()}
        style={{
          width: 60,
          background: "#0a0a1a",
          color: "#fff",
          border: "1px solid #555",
          borderRadius: 4,
          padding: "4px 6px",
          fontSize: 13,
          fontFamily: "monospace",
        }}
        placeholder="0"
      />
      <button
        onClick={handleGo}
        style={{
          background: "#0083C7",
          color: "#fff",
          border: "none",
          borderRadius: 4,
          padding: "4px 12px",
          cursor: "pointer",
          fontSize: 13,
        }}
      >
        Go
      </button>
      <button
        onClick={() => setOpen(false)}
        style={{
          background: "transparent",
          color: "#888",
          border: "none",
          cursor: "pointer",
          fontSize: 16,
        }}
      >
        ✕
      </button>
    </div>
  );
}
