import { useRef, useEffect, useCallback, useState } from "react";
import {
  Application,
  Container,
  Graphics,
  FederatedPointerEvent,
} from "pixi.js";
import type { CanvasPixel } from "../hooks/useCanvas";

const PIXEL_SIZE = 16;
const GRID_COLOR = 0xdddddd;
const HOVER_COLOR = 0x4444ff;

interface PixiCanvasProps {
  pixels: Map<string, CanvasPixel>;
  selectedColor: string;
  onPixelClick: (x: number, y: number) => void;
  onPixelHover: (x: number, y: number) => void;
}

export default function PixiCanvas({
  pixels,
  selectedColor: _selectedColor,
  onPixelClick,
  onPixelHover,
}: PixiCanvasProps) {
  void _selectedColor;
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const worldRef = useRef<Container | null>(null);
  const pixelLayerRef = useRef<Container | null>(null);
  const gridLayerRef = useRef<Graphics | null>(null);
  const hoverRef = useRef<Graphics | null>(null);
  const pixelGraphicsRef = useRef<Map<string, Graphics>>(new Map());

  // Panning state
  const panning = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const clickStart = useRef({ x: 0, y: 0 });

  // Zoom state
  const [zoom, setZoom] = useState(1);

  const initApp = useCallback(async () => {
    if (!containerRef.current || appRef.current) return;

    const app = new Application();
    await app.init({
      resizeTo: containerRef.current,
      background: 0xf0f0f0,
      antialias: false,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    });

    containerRef.current.appendChild(app.canvas as HTMLCanvasElement);
    appRef.current = app;

    // World container for pan/zoom
    const world = new Container();
    world.eventMode = "static";
    world.hitArea = { contains: () => true };
    app.stage.addChild(world);
    worldRef.current = world;

    // Grid layer
    const grid = new Graphics();
    world.addChild(grid);
    gridLayerRef.current = grid;

    // Pixel layer
    const pixelLayer = new Container();
    world.addChild(pixelLayer);
    pixelLayerRef.current = pixelLayer;

    // Hover highlight
    const hover = new Graphics();
    hover.alpha = 0.4;
    world.addChild(hover);
    hoverRef.current = hover;

    // Center the world
    world.x = app.screen.width / 2;
    world.y = app.screen.height / 2;

    drawGrid(grid);

    // ─── Events ────────────────────────────────────────────────

    world.on("pointerdown", (e: FederatedPointerEvent) => {
      lastPos.current = { x: e.globalX, y: e.globalY };
      clickStart.current = { x: e.globalX, y: e.globalY };
      if (e.button === 0) {
        // Left click: track for pixel placement (no panning)
        panning.current = false;
      } else {
        // Middle/right click: start panning
        panning.current = true;
      }
    });

    world.on("pointermove", (e: FederatedPointerEvent) => {
      const dx = e.globalX - lastPos.current.x;
      const dy = e.globalY - lastPos.current.y;

      // Only pan with middle/right button drag
      if (panning.current && e.buttons > 0) {
        world.x += dx;
        world.y += dy;
        lastPos.current = { x: e.globalX, y: e.globalY };
      }

      // Hover highlight
      const local = world.toLocal(e.global);
      const gx = Math.floor(local.x / PIXEL_SIZE);
      const gy = Math.floor(local.y / PIXEL_SIZE);
      if (hover) {
        hover.clear();
        hover.rect(gx * PIXEL_SIZE, gy * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
        hover.fill(HOVER_COLOR);
      }
      onPixelHover(gx, gy);
    });

    world.on("pointerup", (e: FederatedPointerEvent) => {
      if (e.button === 0 && !panning.current) {
        // Left click: place pixel (only if we didn't pan)
        const totalDx = Math.abs(e.globalX - clickStart.current.x);
        const totalDy = Math.abs(e.globalY - clickStart.current.y);
        if (totalDx < 6 && totalDy < 6) {
          const local = world.toLocal(e.global);
          const gx = Math.floor(local.x / PIXEL_SIZE);
          const gy = Math.floor(local.y / PIXEL_SIZE);
          onPixelClick(gx, gy);
        }
      }
      panning.current = false;
    });

    // Zoom with mouse wheel
    containerRef.current.addEventListener(
      "wheel",
      (e: WheelEvent) => {
        e.preventDefault();
        const scaleFactor = e.deltaY < 0 ? 1.1 : 0.9;
        const newScale = Math.min(
          10,
          Math.max(0.1, world.scale.x * scaleFactor),
        );

        // Zoom toward mouse position
        const mouseX = e.offsetX;
        const mouseY = e.offsetY;
        const worldPos = {
          x: (mouseX - world.x) / world.scale.x,
          y: (mouseY - world.y) / world.scale.y,
        };

        world.scale.set(newScale);
        world.x = mouseX - worldPos.x * newScale;
        world.y = mouseY - worldPos.y * newScale;

        setZoom(newScale);
      },
      { passive: false },
    );

    return () => {
      app.destroy(true);
      appRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Init
  useEffect(() => {
    initApp();
  }, [initApp]);

  // Update pixels when data changes
  useEffect(() => {
    const pixelLayer = pixelLayerRef.current;
    if (!pixelLayer) return;

    const existing = pixelGraphicsRef.current;
    const seen = new Set<string>();

    for (const [key, pixel] of pixels) {
      seen.add(key);
      let g = existing.get(key);
      if (!g) {
        g = new Graphics();
        pixelLayer.addChild(g);
        existing.set(key, g);
      }
      g.clear();
      g.rect(
        pixel.x * PIXEL_SIZE,
        pixel.y * PIXEL_SIZE,
        PIXEL_SIZE,
        PIXEL_SIZE,
      );
      g.fill(pixel.color);
    }

    // Remove pixels that no longer exist
    for (const [key, g] of existing) {
      if (!seen.has(key)) {
        pixelLayer.removeChild(g);
        g.destroy();
        existing.delete(key);
      }
    }
  }, [pixels]);

  return (
    <div
      ref={containerRef}
      style={{
        width: "100%",
        height: "100%",
        cursor: "crosshair",
        overflow: "hidden",
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        style={{
          position: "absolute",
          bottom: 8,
          right: 8,
          background: "rgba(0,0,0,0.6)",
          color: "#fff",
          padding: "4px 8px",
          borderRadius: 4,
          fontSize: 12,
          pointerEvents: "none",
          zIndex: 10,
        }}
      >
        {Math.round(zoom * 100)}%
      </div>
    </div>
  );
}

function drawGrid(graphics: Graphics) {
  graphics.clear();
  const range = 100; // draw grid for -range to +range
  for (let x = -range; x <= range; x++) {
    graphics.moveTo(x * PIXEL_SIZE, -range * PIXEL_SIZE);
    graphics.lineTo(x * PIXEL_SIZE, range * PIXEL_SIZE);
    graphics.stroke({ width: 0.5, color: GRID_COLOR });
  }
  for (let y = -range; y <= range; y++) {
    graphics.moveTo(-range * PIXEL_SIZE, y * PIXEL_SIZE);
    graphics.lineTo(range * PIXEL_SIZE, y * PIXEL_SIZE);
    graphics.stroke({ width: 0.5, color: GRID_COLOR });
  }
}
