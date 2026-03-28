import { useEffect, useState } from "react";
import { getPixelInfo } from "../services/api";
import type { Pixel } from "../types";

interface PixelInfoProps {
  x: number;
  y: number;
}

export default function PixelInfo({ x, y }: PixelInfoProps) {
  const [pixel, setPixel] = useState<Pixel | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getPixelInfo(x, y)
      .then((res) => {
        if (!cancelled) {
          setPixel(res.success ? (res.data ?? null) : null);
        }
      })
      .catch(() => {
        if (!cancelled) setPixel(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [x, y]);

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
        Pixel ({x}, {y})
      </div>
      {loading && <div style={{ color: "#888" }}>Loading...</div>}
      {!loading && !pixel && <div style={{ color: "#888" }}>Empty pixel</div>}
      {!loading && pixel && (
        <>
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
                backgroundColor: pixel.color,
                border: "1px solid #555",
                borderRadius: 3,
              }}
            />
            <span style={{ color: "#aaa" }}>{pixel.color}</span>
          </div>
          <div>
            Author: <span style={{ color: "#4488ff" }}>{pixel.username}</span>
          </div>
          <div style={{ color: "#888", fontSize: 11, marginTop: 4 }}>
            {new Date(pixel.updatedAt).toLocaleString()}
          </div>
        </>
      )}
    </div>
  );
}
