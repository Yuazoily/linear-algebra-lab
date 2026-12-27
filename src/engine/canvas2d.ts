import type { Mat, ThemeMode, Vec2 } from '../core/types';
import { clamp } from './animator';
import { getThemePalette, type ThemePalette } from './theme';

export interface DragHandle2D {
  id: string;
  pos: Vec2;
  radius?: number;
  color?: string;
  label?: string;
  onDrag: (newPos: Vec2) => void;
  onDragEnd?: () => void;
}

export interface Canvas2DOptions {
  theme?: ThemeMode;
  center?: Vec2;
  scale?: number;
  minScale?: number;
  maxScale?: number;
  enablePan?: boolean;
  enableZoom?: boolean;
  snapStep?: number;
  onViewChange?: () => void;
}

export class Canvas2DScene {
  readonly host: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private palette: ThemePalette;

  private center: Vec2;
  private defaultCenter: Vec2;
  private scale: number;
  private defaultScale: number;
  private minScale: number;
  private maxScale: number;
  private enablePan: boolean;
  private enableZoom: boolean;
  private snapStep: number;
  private onViewChange?: () => void;

  private width = 800;
  private height = 560;
  private dpr = 1;

  private handles: DragHandle2D[] = [];
  private activeHandle: DragHandle2D | null = null;
  private hoveredHandleId: string | null = null;
  private isPanning = false;
  private lastPointerScreen: Vec2 = [0, 0];

  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private getPointerCoords(e: PointerEvent | WheelEvent): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? this.width / rect.width : 1;
    const scaleY = rect.height > 0 ? this.height / rect.height : 1;
    return [(e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY];
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const [sx, sy] = this.getPointerCoords(e);
    this.lastPointerScreen = [sx, sy];

    if (e.button === 0) {
      const hit = this.hitTestHandle(sx, sy);
      if (hit) {
        this.activeHandle = hit;
        this.canvas.style.cursor = 'grabbing';
        try {
          this.canvas.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore in headless/stub environments
        }
        this.onViewChange?.();
        e.preventDefault();
        return;
      }
    }

    if (this.enablePan && (e.button === 0 || e.button === 1)) {
      this.isPanning = true;
      this.canvas.style.cursor = 'grabbing';
      try {
        this.canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore in headless/stub environments
      }
      e.preventDefault();
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const [sx, sy] = this.getPointerCoords(e);

    if (this.activeHandle) {
      const world = this.screenToWorld(sx, sy);
      const snapped: Vec2 = e.shiftKey
        ? [
            Math.round(world[0] / this.snapStep) * this.snapStep,
            Math.round(world[1] / this.snapStep) * this.snapStep,
          ]
        : world;
      this.activeHandle.onDrag(snapped);
      return;
    }

    if (this.isPanning) {
      const dx = sx - this.lastPointerScreen[0];
      const dy = sy - this.lastPointerScreen[1];
      this.lastPointerScreen = [sx, sy];
      this.center = [
        this.center[0] - dx / this.scale,
        this.center[1] + dy / this.scale,
      ];
      this.onViewChange?.();
      return;
    }

    const hit = this.hitTestHandle(sx, sy);
    const nextHover = hit ? hit.id : null;
    const hoverChanged = nextHover !== this.hoveredHandleId;
    this.hoveredHandleId = nextHover;
    this.canvas.style.cursor = hit ? 'grab' : 'default';
    if (hoverChanged) {
      this.onViewChange?.();
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const hadActive = this.activeHandle !== null;
    if (this.activeHandle) {
      const ended = this.activeHandle;
      this.activeHandle = null;
      ended.onDragEnd?.();
    }
    this.isPanning = false;
    try {
      if (this.canvas.hasPointerCapture?.(e.pointerId)) {
        this.canvas.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const [sx, sy] = this.getPointerCoords(e);
    const hit = this.hitTestHandle(sx, sy);
    const nextHover = hit ? hit.id : null;
    const hoverChanged = nextHover !== this.hoveredHandleId;
    this.hoveredHandleId = nextHover;
    this.canvas.style.cursor = hit ? 'grab' : 'default';
    if (hadActive || hoverChanged) {
      this.onViewChange?.();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.destroyed || !this.enableZoom) return;
    e.preventDefault();
    const [sx, sy] = this.getPointerCoords(e);
    const before = this.screenToWorld(sx, sy);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    this.scale = clamp(this.scale * factor, this.minScale, this.maxScale);
    const after = this.screenToWorld(sx, sy);
    this.center = [
      this.center[0] + (before[0] - after[0]),
      this.center[1] + (before[1] - after[1]),
    ];
    this.onViewChange?.();
  };

  private readonly handleDblClick = (): void => {
    if (this.destroyed) return;
    this.center = [...this.defaultCenter] as Vec2;
    this.scale = this.defaultScale;
    this.onViewChange?.();
  };

  constructor(host: HTMLElement, opts: Canvas2DOptions = {}) {
    this.host = host;
    this.palette = getThemePalette(opts.theme ?? 'dark');
    this.center = opts.center ? [...opts.center] : [0, 0];
    this.defaultCenter = [...this.center];
    this.scale = opts.scale ?? 56;
    this.defaultScale = this.scale;
    this.minScale = opts.minScale ?? 14;
    this.maxScale = opts.maxScale ?? 260;
    this.enablePan = opts.enablePan ?? true;
    this.enableZoom = opts.enableZoom ?? true;
    this.snapStep = opts.snapStep ?? 0.25;
    this.onViewChange = opts.onViewChange;

    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.host.appendChild(this.canvas);

    this.ctx =
      typeof this.canvas.getContext === 'function'
        ? this.canvas.getContext('2d')
        : null;

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('dblclick', this.handleDblClick);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.resize();
        this.onViewChange?.();
      });
      this.resizeObserver.observe(this.host);
    }

    this.resize();
  }

  getPalette(): ThemePalette {
    return this.palette;
  }

  getContext(): CanvasRenderingContext2D | null {
    return this.ctx;
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  getSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  getView(): { center: Vec2; scale: number } {
    return { center: [...this.center], scale: this.scale };
  }

  setView(center: Vec2, scale?: number): void {
    this.center = [...center];
    if (scale !== undefined) {
      this.scale = clamp(scale, this.minScale, this.maxScale);
    }
  }

  getHoveredHandleId(): string | null {
    return this.hoveredHandleId;
  }

  setTheme(theme: ThemeMode): void {
    this.palette = getThemePalette(theme);
  }

  setHandles(handles: DragHandle2D[]): void {
    this.handles = handles;
  }

  resize(): void {
    if (this.destroyed) return;
    const rect =
      typeof this.host.getBoundingClientRect === 'function'
        ? this.host.getBoundingClientRect()
        : { width: 800, height: 560 };
    const w = Math.max(1, Math.floor(rect.width || this.host.clientWidth || 800));
    const h = Math.max(1, Math.floor(rect.height || this.host.clientHeight || 560));
    this.dpr =
      typeof globalThis.devicePixelRatio === 'number' &&
      globalThis.devicePixelRatio > 0
        ? globalThis.devicePixelRatio
        : 1;
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (this.ctx && typeof this.ctx.setTransform === 'function') {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  worldToScreen(p: Vec2): Vec2 {
    return [
      this.width * 0.5 + (p[0] - this.center[0]) * this.scale,
      this.height * 0.5 - (p[1] - this.center[1]) * this.scale,
    ];
  }

  screenToWorld(sx: number, sy: number): Vec2 {
    return [
      this.center[0] + (sx - this.width * 0.5) / this.scale,
      this.center[1] - (sy - this.height * 0.5) / this.scale,
    ];
  }

  private hitTestHandle(sx: number, sy: number): DragHandle2D | null {
    let best: DragHandle2D | null = null;
    let bestDistSq = Infinity;
    for (let i = this.handles.length - 1; i >= 0; i--) {
      const h = this.handles[i];
      const [hx, hy] = this.worldToScreen(h.pos);
      const r = h.radius ?? 14;
      const dx = sx - hx;
      const dy = sy - hy;
      const distSq = dx * dx + dy * dy;
      if (distSq <= r * r && distSq < bestDistSq) {
        best = h;
        bestDistSq = distSq;
      }
    }
    return best;
  }

  clear(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = this.palette.bg;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  drawGrid(
    opts: {
      step?: number;
      showNumbers?: boolean;
      showAxes?: boolean;
      alpha?: number;
      dashed?: boolean;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const step = opts.step ?? 1;
    const showNumbers = opts.showNumbers ?? true;
    const showAxes = opts.showAxes ?? true;
    const alpha = opts.alpha ?? 1;
    const dashed = opts.dashed ?? false;

    const topLeft = this.screenToWorld(0, 0);
    const bottomRight = this.screenToWorld(this.width, this.height);
    const minX = Math.floor(topLeft[0] / step) * step;
    const maxX = Math.ceil(bottomRight[0] / step) * step;
    const minY = Math.floor(bottomRight[1] / step) * step;
    const maxY = Math.ceil(topLeft[1] / step) * step;

    ctx.save();
    if (alpha !== 1) ctx.globalAlpha = alpha;
    if (dashed) ctx.setLineDash([4, 4]);
    const minorStep = step * 0.5;
    if (minorStep * this.scale >= 12) {
      ctx.strokeStyle = this.palette.gridMinor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = minX; x <= maxX; x += minorStep) {
        const [sx] = this.worldToScreen([x, 0]);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, this.height);
      }
      for (let y = minY; y <= maxY; y += minorStep) {
        const [, sy] = this.worldToScreen([0, y]);
        ctx.moveTo(0, sy);
        ctx.lineTo(this.width, sy);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = this.palette.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = minX; x <= maxX; x += step) {
      const [sx] = this.worldToScreen([x, 0]);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, this.height);
    }
    for (let y = minY; y <= maxY; y += step) {
      const [, sy] = this.worldToScreen([0, y]);
      ctx.moveTo(0, sy);
      ctx.lineTo(this.width, sy);
    }
    ctx.stroke();

    if (showAxes) {
      const [ox, oy] = this.worldToScreen([0, 0]);
      ctx.strokeStyle = this.palette.axis;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, oy);
      ctx.lineTo(this.width, oy);
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, this.height);
      ctx.stroke();
    }

    ctx.setLineDash([]);
    if (showNumbers && step * this.scale >= 22) {
      ctx.fillStyle = this.palette.textMuted;
      ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const [, oy] = this.worldToScreen([0, 0]);
      const [ox] = this.worldToScreen([0, 0]);
      const clampedOy = clamp(oy, 12, this.height - 16);
      const clampedOx = clamp(ox, 18, this.width - 18);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let x = minX; x <= maxX; x += step) {
        if (Math.abs(x) < 1e-6) continue;
        const [sx] = this.worldToScreen([x, 0]);
        ctx.fillText(Number(x.toFixed(2)).toString(), sx, clampedOy + 4);
      }

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let y = minY; y <= maxY; y += step) {
        if (Math.abs(y) < 1e-6) continue;
        const [, sy] = this.worldToScreen([0, y]);
        ctx.fillText(Number(y.toFixed(2)).toString(), clampedOx - 5, sy);
      }
    }
    ctx.restore();
  }

  drawTransformedGrid(
    M: Mat,
    opts: { range?: number; step?: number; color?: string; alpha?: number } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const range = opts.range ?? 8;
    const step = opts.step ?? 1;
    const color = opts.color ?? this.palette.primary;
    const alpha = opts.alpha ?? 0.35;

    const transform = (x: number, y: number): Vec2 => [
      M[0][0] * x + M[0][1] * y,
      M[1][0] * x + M[1][1] * y,
    ];

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.beginPath();

    for (let x = -range; x <= range; x += step) {
      const a = this.worldToScreen(transform(x, -range));
      const b = this.worldToScreen(transform(x, range));
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    for (let y = -range; y <= range; y += step) {
      const a = this.worldToScreen(transform(-range, y));
      const b = this.worldToScreen(transform(range, y));
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawTransformedCoordinateSystem(
    M: Mat,
    opts: {
      range?: number;
      step?: number;
      color?: string;
      axisXColor?: string;
      axisYColor?: string;
      numberColor?: string;
      alpha?: number;
      showMinor?: boolean;
      showAxes?: boolean;
      showNumbers?: boolean;
      dashed?: boolean;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const step = opts.step ?? 1;
    const color = opts.color ?? this.palette.primary;
    const alpha = opts.alpha ?? 0.48;
    const showMinor = opts.showMinor ?? true;
    const showAxes = opts.showAxes ?? true;
    const showNumbers = opts.showNumbers ?? true;
    const dashed = opts.dashed ?? false;

    const a = M[0][0];
    const b = M[0][1];
    const c = M[1][0];
    const d = M[1][1];

    const transform = (x: number, y: number): Vec2 => [
      a * x + b * y,
      c * x + d * y,
    ];

    // Adaptive viewport-covering bounds in preimage (u, v) coordinates
    let uMin = -18;
    let uMax = 18;
    let vMin = -18;
    let vMax = 18;
    if (opts.range !== undefined) {
      uMin = -opts.range;
      uMax = opts.range;
      vMin = -opts.range;
      vMax = opts.range;
    } else {
      const det = a * d - b * c;
      if (Math.abs(det) > 0.08) {
        const corners: Vec2[] = [
          this.screenToWorld(0, 0),
          this.screenToWorld(this.width, 0),
          this.screenToWorld(this.width, this.height),
          this.screenToWorld(0, this.height),
        ];
        let minU = Infinity;
        let maxU = -Infinity;
        let minV = Infinity;
        let maxV = -Infinity;
        for (const [wx, wy] of corners) {
          const u = (d * wx - b * wy) / det;
          const v = (-c * wx + a * wy) / det;
          if (u < minU) minU = u;
          if (u > maxU) maxU = u;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        uMin = clamp(Math.floor((minU - 1) / step) * step, -28, 28);
        uMax = clamp(Math.ceil((maxU + 1) / step) * step, -28, 28);
        vMin = clamp(Math.floor((minV - 1) / step) * step, -28, 28);
        vMax = clamp(Math.ceil((maxV + 1) / step) * step, -28, 28);
      }
    }

    const len1Px = Math.hypot(a, c) * this.scale;
    const len2Px = Math.hypot(b, d) * this.scale;

    ctx.save();

    // Minor grid
    if (showMinor && Math.min(len1Px, len2Px) * 0.5 >= 12 && Math.max(len1Px, len2Px) > 1e-3) {
      ctx.globalAlpha = alpha * 0.38;
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.9;
      if (dashed) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      for (let x = uMin + step * 0.5; x < uMax; x += step) {
        const p0 = this.worldToScreen(transform(x, vMin));
        const p1 = this.worldToScreen(transform(x, vMax));
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
      }
      for (let y = vMin + step * 0.5; y < vMax; y += step) {
        const p0 = this.worldToScreen(transform(uMin, y));
        const p1 = this.worldToScreen(transform(uMax, y));
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
      }
      ctx.stroke();
    }

    // Major grid
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    if (dashed) ctx.setLineDash([6, 4]);
    else ctx.setLineDash([]);
    ctx.beginPath();
    for (let x = uMin; x <= uMax; x += step) {
      if (showAxes && Math.abs(x) < 1e-6) continue;
      const p0 = this.worldToScreen(transform(x, vMin));
      const p1 = this.worldToScreen(transform(x, vMax));
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    for (let y = vMin; y <= vMax; y += step) {
      if (showAxes && Math.abs(y) < 1e-6) continue;
      const p0 = this.worldToScreen(transform(uMin, y));
      const p1 = this.worldToScreen(transform(uMax, y));
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();

    const originS = this.worldToScreen([0, 0]);
    const e1S = this.worldToScreen(transform(1, 0));
    const e2S = this.worldToScreen(transform(0, 1));
    const dx1 = e1S[0] - originS[0];
    const dy1 = e1S[1] - originS[1];
    const L1 = Math.hypot(dx1, dy1);
    const dx2 = e2S[0] - originS[0];
    const dy2 = e2S[1] - originS[1];
    const L2 = Math.hypot(dx2, dy2);

    // Transformed X/Y axes (styled as the native coordinate axes)
    if (showAxes) {
      ctx.globalAlpha = Math.min(1, alpha + 0.45);
      ctx.lineWidth = 2.1;
      if (dashed) ctx.setLineDash([6, 4]);
      else ctx.setLineDash([]);

      // X-axis (v = 0)
      ctx.strokeStyle = opts.axisXColor ?? this.palette.axis;
      ctx.beginPath();
      const xStart = this.worldToScreen(transform(uMin, 0));
      const xEnd = this.worldToScreen(transform(uMax, 0));
      ctx.moveTo(xStart[0], xStart[1]);
      ctx.lineTo(xEnd[0], xEnd[1]);
      if (len1Px >= 18 && L1 > 1e-3) {
        const nx = -dy1 / L1;
        const ny = dx1 / L1;
        for (let k = uMin; k <= uMax; k += step) {
          if (Math.abs(k) < 1e-6) continue;
          const tk = this.worldToScreen(transform(k, 0));
          ctx.moveTo(tk[0] - nx * 4.5, tk[1] - ny * 4.5);
          ctx.lineTo(tk[0] + nx * 4.5, tk[1] + ny * 4.5);
        }
      }
      ctx.stroke();

      // Y-axis (u = 0)
      ctx.strokeStyle = opts.axisYColor ?? this.palette.axis;
      ctx.beginPath();
      const yStart = this.worldToScreen(transform(0, vMin));
      const yEnd = this.worldToScreen(transform(0, vMax));
      ctx.moveTo(yStart[0], yStart[1]);
      ctx.lineTo(yEnd[0], yEnd[1]);
      if (len2Px >= 18 && L2 > 1e-3) {
        const nx = -dy2 / L2;
        const ny = dx2 / L2;
        for (let k = vMin; k <= vMax; k += step) {
          if (Math.abs(k) < 1e-6) continue;
          const tk = this.worldToScreen(transform(0, k));
          ctx.moveTo(tk[0] - nx * 4.5, tk[1] - ny * 4.5);
          ctx.lineTo(tk[0] + nx * 4.5, tk[1] + ny * 4.5);
        }
      }
      ctx.stroke();

      // Crisp origin dot
      ctx.setLineDash([]);
      ctx.fillStyle = this.palette.text;
      ctx.beginPath();
      ctx.arc(originS[0], originS[1], 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp transformed tick numbers
    if (showNumbers) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = opts.numberColor ?? this.palette.text;
      ctx.font = '11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const pad = 18;
      const inBounds = (px: number, py: number): boolean =>
        px >= pad && px <= this.width - pad && py >= pad && py <= this.height - pad;

      if (len1Px >= 24 && L1 > 1e-3) {
        let nx = -dy1 / L1;
        let ny = dx1 / L1;
        if (ny < -1e-6) {
          nx = -nx;
          ny = -ny;
        }
        for (let k = uMin; k <= uMax; k += step) {
          if (Math.abs(k) < 1e-6) continue;
          const tk = this.worldToScreen(transform(k, 0));
          const lx = tk[0] + nx * 13;
          const ly = tk[1] + ny * 13;
          if (inBounds(lx, ly)) {
            ctx.fillText(Number(k.toFixed(2)).toString(), lx, ly);
          }
        }
      }

      const sinBetween =
        (Math.abs(a * d - b * c) * this.scale * this.scale) /
        Math.max(1e-6, len1Px * len2Px);
      if (len2Px >= 24 && L2 > 1e-3 && sinBetween > 0.12) {
        let nx = -dy2 / L2;
        let ny = dx2 / L2;
        if (ny < -1e-6) {
          nx = -nx;
          ny = -ny;
        }
        for (let k = vMin; k <= vMax; k += step) {
          if (Math.abs(k) < 1e-6) continue;
          const tk = this.worldToScreen(transform(0, k));
          const lx = tk[0] + nx * 13;
          const ly = tk[1] + ny * 13;
          if (inBounds(lx, ly)) {
            ctx.fillText(Number(k.toFixed(2)).toString(), lx, ly);
          }
        }
      }
    }

    ctx.restore();
  }

  drawLine(
    a: Vec2,
    b: Vec2,
    opts: {
      color?: string;
      width?: number;
      dashed?: boolean;
      dash?: number[];
      alpha?: number;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sa = this.worldToScreen(a);
    const sb = this.worldToScreen(b);
    ctx.save();
    ctx.strokeStyle = opts.color ?? this.palette.text;
    ctx.lineWidth = opts.width ?? 2;
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.dashed || opts.dash) {
      ctx.setLineDash(opts.dash ?? [6, 5]);
    }
    ctx.beginPath();
    ctx.moveTo(sa[0], sa[1]);
    ctx.lineTo(sb[0], sb[1]);
    ctx.stroke();
    ctx.restore();
  }

  drawInfiniteLine(
    point: Vec2,
    dir: Vec2,
    opts: {
      color?: string;
      width?: number;
      dashed?: boolean;
      alpha?: number;
    } = {}
  ): void {
    const len = Math.hypot(dir[0], dir[1]);
    if (len < 1e-9) return;
    const ux = dir[0] / len;
    const uy = dir[1] / len;
    const span = Math.max(this.width, this.height) / this.scale + 20;
    const a: Vec2 = [point[0] - ux * span, point[1] - uy * span];
    const b: Vec2 = [point[0] + ux * span, point[1] + uy * span];
    this.drawLine(a, b, opts);
  }

  drawVector(
    from: Vec2,
    to: Vec2,
    opts: {
      color?: string;
      width?: number;
      headSize?: number;
      label?: string;
      dashed?: boolean;
      alpha?: number;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sa = this.worldToScreen(from);
    const sb = this.worldToScreen(to);
    const dx = sb[0] - sa[0];
    const dy = sb[1] - sa[1];
    const len = Math.hypot(dx, dy);
    const color = opts.color ?? this.palette.primary;
    const width = opts.width ?? 2.6;
    const headSize = Math.min(opts.headSize ?? 11, Math.max(5, len * 0.45));

    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';

    if (len < 1e-3) {
      ctx.beginPath();
      ctx.arc(sa[0], sa[1], 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const angle = Math.atan2(dy, dx);
    const endX = sb[0] - Math.cos(angle) * (headSize * 0.65);
    const endY = sb[1] - Math.sin(angle) * (headSize * 0.65);

    if (opts.dashed) ctx.setLineDash([6, 4]);
    if (this.palette.mode === 'dark' && !opts.dashed && (opts.alpha ?? 1) >= 0.75) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.moveTo(sa[0], sa[1]);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(sb[0], sb[1]);
    ctx.lineTo(
      sb[0] - headSize * Math.cos(angle - Math.PI / 7),
      sb[1] - headSize * Math.sin(angle - Math.PI / 7)
    );
    ctx.lineTo(
      sb[0] - headSize * Math.cos(angle + Math.PI / 7),
      sb[1] - headSize * Math.sin(angle + Math.PI / 7)
    );
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    if (opts.label) {
      const nx = -Math.sin(angle);
      const ny = Math.cos(angle);
      const lx = (sa[0] + sb[0]) * 0.5 + nx * 14;
      const ly = (sa[1] + sb[1]) * 0.5 + ny * 14;
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.label, lx, ly);
    }
    ctx.restore();
  }

  drawPolygon(
    pts: Vec2[],
    opts: {
      fill?: string;
      stroke?: string;
      width?: number;
      alpha?: number;
      dashed?: boolean;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx || pts.length < 2) return;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    const s0 = this.worldToScreen(pts[0]);
    ctx.moveTo(s0[0], s0[1]);
    for (let i = 1; i < pts.length; i++) {
      const si = this.worldToScreen(pts[i]);
      ctx.lineTo(si[0], si[1]);
    }
    ctx.closePath();
    if (opts.fill) {
      ctx.fillStyle = opts.fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.width ?? 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCircle(
    center: Vec2,
    r: number,
    opts: {
      fill?: string;
      stroke?: string;
      width?: number;
      dashed?: boolean;
      alpha?: number;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sc = this.worldToScreen(center);
    const sr = Math.max(0, r * this.scale);
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(sc[0], sc[1], sr, 0, Math.PI * 2);
    if (opts.fill) {
      ctx.fillStyle = opts.fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.width ?? 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawEllipseTransformed(
    M: Mat,
    opts: {
      center?: Vec2;
      radius?: number;
      fill?: string;
      stroke?: string;
      width?: number;
      segments?: number;
      alpha?: number;
    } = {}
  ): void {
    const c = opts.center ?? [0, 0];
    const r = opts.radius ?? 1;
    const segs = opts.segments ?? 72;
    const pts: Vec2[] = [];
    for (let i = 0; i < segs; i++) {
      const t = (i / segs) * Math.PI * 2;
      const ux = Math.cos(t) * r;
      const uy = Math.sin(t) * r;
      pts.push([
        c[0] + M[0][0] * ux + M[0][1] * uy,
        c[1] + M[1][0] * ux + M[1][1] * uy,
      ]);
    }
    this.drawPolygon(pts, {
      fill: opts.fill,
      stroke: opts.stroke ?? this.palette.secondary,
      width: opts.width ?? 2,
      alpha: opts.alpha,
    });
  }

  drawPoint(
    p: Vec2,
    opts: { radius?: number; color?: string; stroke?: string; label?: string } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sp = this.worldToScreen(p);
    const radius = opts.radius ?? 5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sp[0], sp[1], radius, 0, Math.PI * 2);
    ctx.fillStyle = opts.color ?? this.palette.primary;
    ctx.fill();
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (opts.label) {
      ctx.fillStyle = this.palette.text;
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(opts.label, sp[0] + radius + 4, sp[1] - 2);
    }
    ctx.restore();
  }

  drawHandles(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const h of this.handles) {
      const sp = this.worldToScreen(h.pos);
      const active =
        this.activeHandle?.id === h.id || this.hoveredHandleId === h.id;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], active ? 10 : 7, 0, Math.PI * 2);
      ctx.fillStyle = active
        ? h.color ?? this.palette.secondary
        : 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.strokeStyle = h.color ?? this.palette.primary;
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawLabel(
    pos: Vec2,
    text: string,
    opts: {
      color?: string;
      align?: CanvasTextAlign;
      baseline?: CanvasTextBaseline;
      offset?: Vec2;
      font?: string;
      bg?: string;
    } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const sp = this.worldToScreen(pos);
    const ox = opts.offset?.[0] ?? 0;
    const oy = opts.offset?.[1] ?? 0;
    const x = sp[0] + ox;
    const y = sp[1] + oy;

    ctx.save();
    ctx.font = opts.font ?? '600 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = opts.align ?? 'center';
    ctx.textBaseline = opts.baseline ?? 'middle';
    if (opts.bg) {
      const m = ctx.measureText(text);
      const padX = 5;
      const padY = 3;
      ctx.fillStyle = opts.bg;
      ctx.fillRect(x - m.width * 0.5 - padX, y - 7 - padY, m.width + padX * 2, 14 + padY * 2);
    }
    ctx.fillStyle = opts.color ?? this.palette.text;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawOriginalReferenceOverlay(
    opts: {
      showUnitSquare?: boolean;
      showUnitCircle?: boolean;
      showBasis?: boolean;
      showNumbers?: boolean;
      alpha?: number;
    } = {}
  ): void {
    const showUnitSquare = opts.showUnitSquare ?? true;
    const showUnitCircle = opts.showUnitCircle ?? false;
    const showBasis = opts.showBasis ?? true;
    const showNumbers = opts.showNumbers ?? true;
    const baseAlpha = opts.alpha ?? 0.92;
    const refColor =
      this.palette.mode === 'dark'
        ? 'rgba(203, 213, 225, 0.56)'
        : 'rgba(51, 65, 85, 0.48)';

    this.drawGrid({
      step: 1,
      showNumbers,
      showAxes: true,
      alpha: baseAlpha,
      dashed: false,
    });

    if (showUnitSquare) {
      this.drawPolygon(
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        {
          fill:
            this.palette.mode === 'dark'
              ? 'rgba(203, 213, 225, 0.05)'
              : 'rgba(15, 23, 42, 0.04)',
          stroke: refColor,
          width: 1.5,
          dashed: true,
          alpha: 0.9,
        }
      );
    }

    if (showUnitCircle) {
      this.drawCircle([0, 0], 1, {
        stroke: refColor,
        width: 1.6,
        dashed: true,
        alpha: 0.85,
      });
    }

    if (showBasis) {
      this.drawVector([0, 0], [1, 0], {
        color: refColor,
        width: 1.7,
        headSize: 8,
        dashed: true,
        alpha: 0.9,
        label: 'e₁',
      });
      this.drawVector([0, 0], [0, 1], {
        color: refColor,
        width: 1.7,
        headSize: 8,
        dashed: true,
        alpha: 0.9,
        label: 'e₂',
      });
    }
  }

  drawLegend(items: Array<{ label: string; color: string }>): void {
    const ctx = this.ctx;
    if (!ctx || items.length === 0) return;
    ctx.save();
    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    const padding = 10;
    const lineH = 20;
    const boxW =
      Math.max(...items.map((it) => ctx.measureText(it.label).width)) + 34;
    const boxH = items.length * lineH + padding * 1.4;
    const x0 = 12;
    const y0 = 12;

    ctx.fillStyle =
      this.palette.mode === 'dark'
        ? 'rgba(13, 17, 23, 0.82)'
        : 'rgba(255, 255, 255, 0.88)';
    ctx.strokeStyle = this.palette.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect?.(x0, y0, boxW, boxH, 8);
    if (!ctx.roundRect) {
      ctx.rect(x0, y0, boxW, boxH);
    }
    ctx.fill();
    ctx.stroke();

    items.forEach((it, idx) => {
      const cy = y0 + padding + idx * lineH + 6;
      ctx.fillStyle = it.color;
      ctx.fillRect(x0 + 10, cy - 4, 12, 8);
      ctx.fillStyle = this.palette.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, x0 + 28, cy);
    });
    ctx.restore();
  }

  toDataURL(): string {
    if (typeof document === 'undefined') return '';
    const off = document.createElement('canvas');
    off.width = this.canvas.width;
    off.height = this.canvas.height;
    const octx = typeof off.getContext === 'function' ? off.getContext('2d') : null;
    if (!octx) {
      return typeof this.canvas.toDataURL === 'function'
        ? this.canvas.toDataURL('image/png')
        : '';
    }
    octx.fillStyle = this.palette.bg;
    octx.fillRect(0, 0, off.width, off.height);
    octx.drawImage(this.canvas, 0, 0);
    return off.toDataURL('image/png');
  }

  exportPNG(filename = 'linear-algebra-lab.png'): void {
    if (typeof document === 'undefined') return;
    const url = this.toDataURL();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('dblclick', this.handleDblClick);
    this.handles = [];
    this.activeHandle = null;
    if (this.canvas.parentElement === this.host) {
      this.host.removeChild(this.canvas);
    }
  }
}
