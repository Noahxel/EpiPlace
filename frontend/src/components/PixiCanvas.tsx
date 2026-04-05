import {
  useRef,
  useEffect,
  useCallback,
  useState,
  useImperativeHandle,
  forwardRef,
} from "react";
import { Application, Container, Graphics } from "pixi.js";
import type { CanvasPixel } from "../hooks/useCanvas";

const PIXEL_SIZE = 16;
const GRID_COLOR = 0xdddddd;
const HOVER_COLOR = 0x4444ff;

export interface PixiCanvasHandle {
  teleportTo: (x: number, y: number) => void;
}

interface PixiCanvasProps {
  pixels: Map<string, CanvasPixel>;
  selectedColor: string;
  onPixelClick: (x: number, y: number) => void;
  onPixelHover: (x: number, y: number) => void;
}

const PixiCanvas = forwardRef<PixiCanvasHandle, PixiCanvasProps>(
  function PixiCanvas(
    { pixels, selectedColor: _selectedColor, onPixelClick, onPixelHover },
    ref,
  ) {
    void _selectedColor;

    const containerRef = useRef<HTMLDivElement>(null);
    const appRef = useRef<Application | null>(null);
    const worldRef = useRef<Container | null>(null);
    const [appReady, setAppReady] = useState(false);
    const [zoom, setZoom] = useState(1);

    // Panning state
    const panning = useRef(false);
    const lastPos = useRef({ x: 0, y: 0 });
    const clickStart = useRef({ x: 0, y: 0 });

    // Keep latest callbacks in refs to avoid stale closures in DOM listeners
    const onPixelClickRef = useRef(onPixelClick);
    const onPixelHoverRef = useRef(onPixelHover);
    useEffect(() => {
      onPixelClickRef.current = onPixelClick;
    }, [onPixelClick]);
    useEffect(() => {
      onPixelHoverRef.current = onPixelHover;
    }, [onPixelHover]);

    // Refs for layers we need to update
    const pixelGfxRef = useRef<Graphics | null>(null);
    const hoverGfxRef = useRef<Graphics | null>(null);
    const gridGfxRef = useRef<Graphics | null>(null);

    // Redraws the grid for the current viewport
    const redrawGrid = useCallback(() => {
      const grid = gridGfxRef.current;
      const app = appRef.current;
      const world = worldRef.current;
      if (!grid || !app || !world) return;

      const scale = world.scale.x;
      const screenW = app.screen.width;
      const screenH = app.screen.height;

      const left = -world.x / scale;
      const top = -world.y / scale;
      const right = (screenW - world.x) / scale;
      const bottom = (screenH - world.y) / scale;

      const x0 = Math.floor(left / PIXEL_SIZE) - 2;
      const x1 = Math.ceil(right / PIXEL_SIZE) + 2;
      const y0 = Math.floor(top / PIXEL_SIZE) - 2;
      const y1 = Math.ceil(bottom / PIXEL_SIZE) + 2;

      grid.clear();
      for (let x = x0; x <= x1; x++) {
        grid.moveTo(x * PIXEL_SIZE, y0 * PIXEL_SIZE);
        grid.lineTo(x * PIXEL_SIZE, y1 * PIXEL_SIZE);
        grid.stroke({ width: 0.5, color: GRID_COLOR });
      }
      for (let y = y0; y <= y1; y++) {
        grid.moveTo(x0 * PIXEL_SIZE, y * PIXEL_SIZE);
        grid.lineTo(x1 * PIXEL_SIZE, y * PIXEL_SIZE);
        grid.stroke({ width: 0.5, color: GRID_COLOR });
      }
    }, []);

    // Expose teleportTo via ref
    useImperativeHandle(
      ref,
      () => ({
        teleportTo: (x: number, y: number) => {
          const app = appRef.current;
          const world = worldRef.current;
          if (!app || !world) return;
          const screenCenterX = app.screen.width / 2;
          const screenCenterY = app.screen.height / 2;
          world.x = screenCenterX - x * PIXEL_SIZE * world.scale.x;
          world.y = screenCenterY - y * PIXEL_SIZE * world.scale.x;
          redrawGrid();
        },
      }),
      [redrawGrid],
    );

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
      app.stage.addChild(world);
      worldRef.current = world;

      // 1. Grid layer
      const grid = new Graphics();
      world.addChild(grid);
      gridGfxRef.current = grid;

      // 2. Pixel layer (single Graphics, redrawn on data change)
      const pixelGfx = new Graphics();
      world.addChild(pixelGfx);
      pixelGfxRef.current = pixelGfx;

      // 3. Hover highlight
      const hover = new Graphics();
      hover.alpha = 0.4;
      world.addChild(hover);
      hoverGfxRef.current = hover;

      // Center origin on screen
      world.x = app.screen.width / 2;
      world.y = app.screen.height / 2;
      redrawGrid();

      // ─── Native DOM events ──────────────────────────────────────

      const canvas = app.canvas as HTMLCanvasElement;
      let dragged = false;

      canvas.addEventListener("mousedown", (e: MouseEvent) => {
        lastPos.current = { x: e.clientX, y: e.clientY };
        clickStart.current = { x: e.clientX, y: e.clientY };
        panning.current = true;
        dragged = false;
      });

      canvas.addEventListener("mousemove", (e: MouseEvent) => {
        const dx = e.clientX - lastPos.current.x;
        const dy = e.clientY - lastPos.current.y;

        if (panning.current && e.buttons > 0) {
          if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            dragged = true;
            world.x += dx;
            world.y += dy;
            lastPos.current = { x: e.clientX, y: e.clientY };
            redrawGrid();
          }
        }

        // Hover
        const rect = canvas.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const wx = (cx - world.x) / world.scale.x;
        const wy = (cy - world.y) / world.scale.y;
        const gx = Math.floor(wx / PIXEL_SIZE);
        const gy = Math.floor(wy / PIXEL_SIZE);

        hover.clear();
        hover.rect(gx * PIXEL_SIZE, gy * PIXEL_SIZE, PIXEL_SIZE, PIXEL_SIZE);
        hover.fill(HOVER_COLOR);
        onPixelHoverRef.current(gx, gy);
      });

      canvas.addEventListener("mouseup", (e: MouseEvent) => {
        if (e.button === 0 && !dragged) {
          const rect = canvas.getBoundingClientRect();
          const cx = e.clientX - rect.left;
          const cy = e.clientY - rect.top;
          const wx = (cx - world.x) / world.scale.x;
          const wy = (cy - world.y) / world.scale.y;
          onPixelClickRef.current(
            Math.floor(wx / PIXEL_SIZE),
            Math.floor(wy / PIXEL_SIZE),
          );
        }
        panning.current = false;
        dragged = false;
      });

      // Zoom
      canvas.addEventListener(
        "wheel",
        (e: WheelEvent) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          const newScale = Math.min(10, Math.max(0.1, world.scale.x * factor));
          const rect = canvas.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const wp = {
            x: (mx - world.x) / world.scale.x,
            y: (my - world.y) / world.scale.y,
          };
          world.scale.set(newScale);
          world.x = mx - wp.x * newScale;
          world.y = my - wp.y * newScale;
          setZoom(newScale);
          redrawGrid();
        },
        { passive: false },
      );

      setAppReady(true);

      return () => {
        app.destroy(true);
        appRef.current = null;
        worldRef.current = null;
        pixelGfxRef.current = null;
        hoverGfxRef.current = null;
        gridGfxRef.current = null;
        setAppReady(false);
      };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      initApp();
    }, [initApp]);

    // ─── Redraw pixels whenever data or readiness changes ─────────

    useEffect(() => {
      if (!appReady) return;
      const g = pixelGfxRef.current;
      if (!g) return;

      g.clear();
      console.log("[PixiCanvas] rendering", pixels.size, "pixels");
      for (const [, pixel] of pixels) {
        const c = parseInt(pixel.color.replace("#", ""), 16);
        g.rect(
          pixel.x * PIXEL_SIZE,
          pixel.y * PIXEL_SIZE,
          PIXEL_SIZE,
          PIXEL_SIZE,
        );
        g.fill(c);
      }
    }, [pixels, appReady]);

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
  },
);

export default PixiCanvas;
