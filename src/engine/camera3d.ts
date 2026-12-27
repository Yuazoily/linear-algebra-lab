import { cross3, dot, normalize, vecAdd, vecScale, vecSub } from '../core/linalg';
import type { ThemeMode, Vec2, Vec3 } from '../core/types';
import { clamp } from './animator';
import { getThemePalette, type ThemePalette } from './theme';

export interface DragHandle3D {
  id: string;
  pos: Vec3;
  radiusPx?: number;
  color?: string;
  label?: string;
  onDrag: (newPos: Vec3) => void;
  onDragEnd?: () => void;
}

export interface Camera3DOptions {
  theme?: ThemeMode;
  yaw?: number;
  pitch?: number;
  distance?: number;
  target?: Vec3;
  fovDeg?: number;
  onViewChange?: () => void;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  visible: boolean;
}

type RenderItem =
  | {
      kind: 'line';
      depth: number;
      a: Vec2;
      b: Vec2;
      color: string;
      width: number;
      dashed: boolean;
      alpha: number;
    }
  | {
      kind: 'arrow';
      depth: number;
      a: Vec2;
      b: Vec2;
      color: string;
      width: number;
      headSize: number;
      alpha: number;
      label?: string;
    }
  | {
      kind: 'poly';
      depth: number;
      pts: Vec2[];
      fill?: string;
      stroke?: string;
      width: number;
      alpha: number;
    }
  | {
      kind: 'point';
      depth: number;
      p: Vec2;
      radius: number;
      color: string;
      stroke?: string;
      label?: string;
    }
  | {
      kind: 'label';
      depth: number;
      p: Vec2;
      text: string;
      color: string;
      font: string;
    };

export class Camera3DScene {
  readonly host: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private palette: ThemePalette;

  private yaw: number;
  private pitch: number;
  private distance: number;
  private target: Vec3;
  private fovDeg: number;

  private readonly defaultYaw: number;
  private readonly defaultPitch: number;
  private readonly defaultDistance: number;
  private readonly defaultTarget: Vec3;
  private onViewChange?: () => void;

  private width = 800;
  private height = 560;
  private dpr = 1;

  private renderQueue: RenderItem[] = [];
  private handles: DragHandle3D[] = [];
  private activeHandle: DragHandle3D | null = null;
  private dragStartPos: Vec3 = [0, 0, 0];
  private dragStartDepth = 5;
  private dragScreenOffset: Vec2 = [0, 0];
  private hoveredHandleId: string | null = null;
  private shouldDrawHandles = false;
  private isOrbiting = false;
  private lastPointerScreen: Vec2 = [0, 0];

  private resizeObserver: ResizeObserver | null = null;
  private destroyed = false;

  private getPointerCoords(e: PointerEvent): Vec2 {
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
        this.activeHandle = hit.handle;
        this.dragStartPos = [...hit.handle.pos] as Vec3;
        this.dragStartDepth = Math.max(0.5, hit.depth);
        this.dragScreenOffset = [hit.sx - hit.anchorX, hit.sy - hit.anchorY];
        this.canvas.style.cursor = 'grabbing';
        try {
          this.canvas.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore
        }
        this.onViewChange?.();
        e.preventDefault();
        return;
      }

      this.isOrbiting = true;
      this.canvas.style.cursor = 'grabbing';
      try {
        this.canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // Ignore
      }
      e.preventDefault();
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.destroyed) return;
    const [sx, sy] = this.getPointerCoords(e);

    if (this.activeHandle) {
      if (e.shiftKey) {
        const dy = sy - this.lastPointerScreen[1];
        const focal = this.getFocalLength();
        const dz = (-dy * this.dragStartDepth) / Math.max(1, focal);
        const nextPos: Vec3 = [
          this.dragStartPos[0],
          this.dragStartPos[1],
          this.dragStartPos[2] + dz,
        ];
        this.activeHandle.onDrag(nextPos);
      } else {
        const adjX = sx - this.dragScreenOffset[0];
        const adjY = sy - this.dragScreenOffset[1];
        const { camPos, forward, right, up } = this.getCameraBasis();
        const focal = this.getFocalLength();
        const ndcX = (adjX - this.width * 0.5) / focal;
        const ndcY = -(adjY - this.height * 0.5) / focal;
        const rayDir = normalize([
          forward[0] + ndcX * right[0] + ndcY * up[0],
          forward[1] + ndcX * right[1] + ndcY * up[1],
          forward[2] + ndcX * right[2] + ndcY * up[2],
        ]) as Vec3;
        const denom = dot(rayDir, forward);
        if (Math.abs(denom) > 1e-5) {
          const t =
            dot(vecSub(this.dragStartPos, camPos), forward) / denom;
          const nextPos = vecAdd(camPos, vecScale(rayDir, t)) as Vec3;
          this.activeHandle.onDrag(nextPos);
        }
      }
      return;
    }

    if (this.isOrbiting) {
      const dx = sx - this.lastPointerScreen[0];
      const dy = sy - this.lastPointerScreen[1];
      this.lastPointerScreen = [sx, sy];
      this.yaw -= dx * 0.008;
      this.pitch = clamp(
        this.pitch + dy * 0.008,
        -Math.PI * 0.48,
        Math.PI * 0.48
      );
      this.onViewChange?.();
      return;
    }

    const hit = this.hitTestHandle(sx, sy);
    const nextHover = hit ? hit.handle.id : null;
    const hoverChanged = nextHover !== this.hoveredHandleId;
    this.hoveredHandleId = nextHover;
    this.canvas.style.cursor = hit ? 'grab' : 'move';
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
      this.dragScreenOffset = [0, 0];
      ended.onDragEnd?.();
    }
    this.isOrbiting = false;
    try {
      if (this.canvas.hasPointerCapture?.(e.pointerId)) {
        this.canvas.releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignore
    }
    const [sx, sy] = this.getPointerCoords(e);
    const hit = this.hitTestHandle(sx, sy);
    const nextHover = hit ? hit.handle.id : null;
    const hoverChanged = nextHover !== this.hoveredHandleId;
    this.hoveredHandleId = nextHover;
    this.canvas.style.cursor = hit ? 'grab' : 'move';
    if (hadActive || hoverChanged) {
      this.onViewChange?.();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.destroyed) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 0.92 : 1.09;
    this.distance = clamp(this.distance * factor, 2.5, 40);
    this.onViewChange?.();
  };

  private readonly handleDblClick = (): void => {
    if (this.destroyed) return;
    this.resetView();
    this.onViewChange?.();
  };

  constructor(host: HTMLElement, opts: Camera3DOptions = {}) {
    this.host = host;
    this.palette = getThemePalette(opts.theme ?? 'dark');
    this.yaw = opts.yaw ?? Math.PI * 0.24;
    this.pitch = opts.pitch ?? Math.PI * 0.17;
    this.distance = opts.distance ?? 9.5;
    this.target = opts.target ? [...opts.target] : [0, 0, 0];
    this.fovDeg = opts.fovDeg ?? 46;

    this.defaultYaw = this.yaw;
    this.defaultPitch = this.pitch;
    this.defaultDistance = this.distance;
    this.defaultTarget = [...this.target];
    this.onViewChange = opts.onViewChange;

    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.style.cursor = 'move';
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

  getHoveredHandleId(): string | null {
    return this.hoveredHandleId;
  }

  setView(opts: {
    yaw?: number;
    pitch?: number;
    distance?: number;
    target?: Vec3;
  }): void {
    if (opts.yaw !== undefined) this.yaw = opts.yaw;
    if (opts.pitch !== undefined) {
      this.pitch = clamp(opts.pitch, -Math.PI * 0.48, Math.PI * 0.48);
    }
    if (opts.distance !== undefined) {
      this.distance = clamp(opts.distance, 2.5, 40);
    }
    if (opts.target !== undefined) this.target = [...opts.target];
  }

  resetView(): void {
    this.yaw = this.defaultYaw;
    this.pitch = this.defaultPitch;
    this.distance = this.defaultDistance;
    this.target = [...this.defaultTarget];
  }

  setTheme(theme: ThemeMode): void {
    this.palette = getThemePalette(theme);
  }

  setHandles(handles: DragHandle3D[]): void {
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

  private getFocalLength(): number {
    const fovRad = (this.fovDeg * Math.PI) / 180;
    return (Math.min(this.width, this.height) * 0.5) / Math.tan(fovRad * 0.5);
  }

  private getCameraBasis(): {
    camPos: Vec3;
    forward: Vec3;
    right: Vec3;
    up: Vec3;
  } {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);

    const camPos: Vec3 = [
      this.target[0] + this.distance * cp * cy,
      this.target[1] + this.distance * cp * sy,
      this.target[2] + this.distance * sp,
    ];
    const forward = normalize(vecSub(this.target, camPos)) as Vec3;
    let right = cross3(forward, [0, 0, 1]);
    if (Math.hypot(right[0], right[1], right[2]) < 1e-6) {
      right = [-sy, cy, 0];
    } else {
      right = normalize(right) as Vec3;
    }
    const up = normalize(cross3(right, forward)) as Vec3;
    return { camPos, forward, right, up };
  }

  project(p: Vec3): ProjectedPoint {
    const { camPos, forward, right, up } = this.getCameraBasis();
    const rel = vecSub(p, camPos);
    const depth = dot(rel, forward);
    const focal = this.getFocalLength();
    if (depth <= 0.1) {
      return { sx: 0, sy: 0, depth, visible: false };
    }
    const xCam = dot(rel, right);
    const yCam = dot(rel, up);
    const sx = this.width * 0.5 + (xCam / depth) * focal;
    const sy = this.height * 0.5 - (yCam / depth) * focal;
    return { sx, sy, depth, visible: true };
  }

  private computeHandleLayouts(): Array<{
    handle: DragHandle3D;
    anchorX: number;
    anchorY: number;
    sx: number;
    sy: number;
    depth: number;
    fanned: boolean;
  }> {
    const projected: Array<{
      handle: DragHandle3D;
      anchorX: number;
      anchorY: number;
      sx: number;
      sy: number;
      depth: number;
      fanned: boolean;
    }> = [];
    for (const h of this.handles) {
      const p = this.project(h.pos);
      if (!p.visible) continue;
      projected.push({
        handle: h,
        anchorX: p.sx,
        anchorY: p.sy,
        sx: p.sx,
        sy: p.sy,
        depth: p.depth,
        fanned: false,
      });
    }
    const n = projected.length;
    const visited = new Array<boolean>(n).fill(false);
    for (let i = 0; i < n; i++) {
      if (visited[i]) continue;
      const cluster: number[] = [];
      const stack = [i];
      visited[i] = true;
      while (stack.length > 0) {
        const cur = stack.pop()!;
        cluster.push(cur);
        for (let j = 0; j < n; j++) {
          if (visited[j]) continue;
          const dx = projected[cur].anchorX - projected[j].anchorX;
          const dy = projected[cur].anchorY - projected[j].anchorY;
          if (dx * dx + dy * dy < 18 * 18) {
            visited[j] = true;
            stack.push(j);
          }
        }
      }
      if (cluster.length >= 2) {
        cluster.sort((a, b) => a - b);
        let cx = 0;
        let cy = 0;
        for (const idx of cluster) {
          cx += projected[idx].anchorX;
          cy += projected[idx].anchorY;
        }
        cx /= cluster.length;
        cy /= cluster.length;
        const k = cluster.length;
        const fanR = Math.min(22, 13 + (k - 2) * 3);
        for (let m = 0; m < k; m++) {
          const item = projected[cluster[m]];
          const ang = -Math.PI * 0.5 + (m / k) * Math.PI * 2;
          item.sx = cx + Math.cos(ang) * fanR;
          item.sy = cy + Math.sin(ang) * fanR;
          item.fanned = true;
        }
      }
    }
    return projected;
  }

  private hitTestHandle(
    sx: number,
    sy: number
  ): {
    handle: DragHandle3D;
    anchorX: number;
    anchorY: number;
    sx: number;
    sy: number;
    depth: number;
    fanned: boolean;
  } | null {
    const layouts = this.computeHandleLayouts();
    let best: (typeof layouts)[number] | null = null;
    let bestDist = Infinity;
    for (const item of layouts) {
      const baseR = item.handle.radiusPx ?? 20;
      const r = item.fanned ? Math.max(12, Math.min(baseR, 15)) : baseR;
      const dx = sx - item.sx;
      const dy = sy - item.sy;
      const dist = Math.hypot(dx, dy);
      if (dist <= r) {
        if (
          !best ||
          dist < bestDist - 4 ||
          (Math.abs(dist - bestDist) <= 4 && item.depth < best.depth)
        ) {
          best = item;
          bestDist = dist;
        }
      }
    }
    return best;
  }

  clear(): void {
    this.renderQueue = [];
    this.shouldDrawHandles = false;
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = this.palette.bg;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();
  }

  drawLine3D(
    a: Vec3,
    b: Vec3,
    opts: { color?: string; width?: number; dashed?: boolean; alpha?: number } = {}
  ): void {
    const pa = this.project(a);
    const pb = this.project(b);
    if (!pa.visible || !pb.visible) return;
    this.renderQueue.push({
      kind: 'line',
      depth: (pa.depth + pb.depth) * 0.5,
      a: [pa.sx, pa.sy],
      b: [pb.sx, pb.sy],
      color: opts.color ?? this.palette.text,
      width: opts.width ?? 1.8,
      dashed: opts.dashed ?? false,
      alpha: opts.alpha ?? 1,
    });
  }

  drawVector3D(
    from: Vec3,
    to: Vec3,
    opts: {
      color?: string;
      width?: number;
      headSize?: number;
      alpha?: number;
      label?: string;
    } = {}
  ): void {
    const pa = this.project(from);
    const pb = this.project(to);
    if (!pa.visible || !pb.visible) return;
    this.renderQueue.push({
      kind: 'arrow',
      depth: (pa.depth + pb.depth) * 0.5,
      a: [pa.sx, pa.sy],
      b: [pb.sx, pb.sy],
      color: opts.color ?? this.palette.primary,
      width: opts.width ?? 2.6,
      headSize: opts.headSize ?? 11,
      alpha: opts.alpha ?? 1,
      label: opts.label,
    });
  }

  drawGridPlane3D(extent = 4, z = 0): void {
    for (let i = -extent; i <= extent; i++) {
      const isAxis = i === 0;
      const color = isAxis ? this.palette.axis : this.palette.gridMajor;
      const alpha = isAxis ? 0.55 : 0.45;
      this.drawLine3D([-extent, i, z], [extent, i, z], {
        color,
        width: isAxis ? 1.4 : 1,
        alpha,
      });
      this.drawLine3D([i, -extent, z], [i, extent, z], {
        color,
        width: isAxis ? 1.4 : 1,
        alpha,
      });
    }
  }

  drawAxes3D(extent = 4): void {
    this.drawVector3D([0, 0, 0], [extent, 0, 0], {
      color: this.palette.accent,
      width: 2,
      headSize: 9,
      label: 'X',
      alpha: 0.85,
    });
    this.drawVector3D([0, 0, 0], [0, extent, 0], {
      color: this.palette.positive,
      width: 2,
      headSize: 9,
      label: 'Y',
      alpha: 0.85,
    });
    this.drawVector3D([0, 0, 0], [0, 0, extent], {
      color: this.palette.primary,
      width: 2,
      headSize: 9,
      label: 'Z',
      alpha: 0.85,
    });
  }

  drawPlaneSpan3D(
    u: Vec3,
    v: Vec3,
    opts: {
      scale?: number;
      fill?: string;
      stroke?: string;
      alpha?: number;
      origin?: Vec3;
      showGrid?: boolean;
    } = {}
  ): void {
    const s = opts.scale ?? 2.2;
    const o = opts.origin ?? [0, 0, 0];
    const uN = normalize(u) as Vec3;
    let vOrth = vecSub(v, vecScale(uN, dot(v, uN)));
    if (Math.hypot(vOrth[0], vOrth[1], vOrth[2]) < 1e-6) return;
    vOrth = normalize(vOrth) as Vec3;

    const corners: Vec3[] = [
      vecAdd(o, vecAdd(vecScale(uN, -s), vecScale(vOrth, -s))) as Vec3,
      vecAdd(o, vecAdd(vecScale(uN, s), vecScale(vOrth, -s))) as Vec3,
      vecAdd(o, vecAdd(vecScale(uN, s), vecScale(vOrth, s))) as Vec3,
      vecAdd(o, vecAdd(vecScale(uN, -s), vecScale(vOrth, s))) as Vec3,
    ];
    const proj = corners.map((c) => this.project(c));
    if (proj.some((p) => !p.visible)) return;
    const depth = proj.reduce((acc, p) => acc + p.depth, 0) / proj.length;
    this.renderQueue.push({
      kind: 'poly',
      depth,
      pts: proj.map((p) => [p.sx, p.sy]),
      fill: opts.fill ?? this.palette.surfacePos,
      stroke: opts.stroke ?? this.palette.primary,
      width: 1.4,
      alpha: opts.alpha ?? 0.45,
    });

    if (opts.showGrid) {
      const divs = 4;
      for (let k = -divs + 1; k < divs; k++) {
        const t = (k / divs) * s;
        this.drawLine3D(
          vecAdd(o, vecAdd(vecScale(uN, t), vecScale(vOrth, -s))) as Vec3,
          vecAdd(o, vecAdd(vecScale(uN, t), vecScale(vOrth, s))) as Vec3,
          { color: opts.stroke ?? this.palette.primary, width: 0.7, alpha: (opts.alpha ?? 0.45) * 0.45 }
        );
        this.drawLine3D(
          vecAdd(o, vecAdd(vecScale(uN, -s), vecScale(vOrth, t))) as Vec3,
          vecAdd(o, vecAdd(vecScale(uN, s), vecScale(vOrth, t))) as Vec3,
          { color: opts.stroke ?? this.palette.primary, width: 0.7, alpha: (opts.alpha ?? 0.45) * 0.45 }
        );
      }
    }
  }

  drawUnitCubeGhost3D(
    opts: { color?: string; alpha?: number } = {}
  ): void {
    const color =
      opts.color ??
      (this.palette.mode === 'dark'
        ? 'rgba(203, 213, 225, 0.6)'
        : 'rgba(51, 65, 85, 0.5)');
    const alpha = opts.alpha ?? 0.85;
    const pts: Vec3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ];
    const edges: Array<[number, number]> = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    for (const [i, j] of edges) {
      this.drawLine3D(pts[i], pts[j], { color, width: 1.35, dashed: true, alpha });
    }
    this.drawVector3D([0, 0, 0], [1, 0, 0], { color, width: 1.5, headSize: 7, alpha: 0.7, label: 'e₁' });
    this.drawVector3D([0, 0, 0], [0, 1, 0], { color, width: 1.5, headSize: 7, alpha: 0.7, label: 'e₂' });
    this.drawVector3D([0, 0, 0], [0, 0, 1], { color, width: 1.5, headSize: 7, alpha: 0.7, label: 'e₃' });
  }

  drawParallelepiped3D(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    opts: {
      origin?: Vec3;
      fill?: string;
      stroke?: string;
      alpha?: number;
    } = {}
  ): void {
    const o = opts.origin ?? [0, 0, 0];
    const p000 = o;
    const p100 = vecAdd(o, a) as Vec3;
    const p010 = vecAdd(o, b) as Vec3;
    const p001 = vecAdd(o, c) as Vec3;
    const p110 = vecAdd(p100, b) as Vec3;
    const p101 = vecAdd(p100, c) as Vec3;
    const p011 = vecAdd(p010, c) as Vec3;
    const p111 = vecAdd(p110, c) as Vec3;

    const faces: Vec3[][] = [
      [p000, p100, p110, p010],
      [p001, p101, p111, p011],
      [p000, p100, p101, p001],
      [p010, p110, p111, p011],
      [p000, p010, p011, p001],
      [p100, p110, p111, p101],
    ];

    const fill = opts.fill ?? this.palette.surfacePos;
    const stroke = opts.stroke ?? this.palette.primary;
    const alpha = opts.alpha ?? 0.38;

    for (const face of faces) {
      const proj = face.map((pt) => this.project(pt));
      if (proj.some((p) => !p.visible)) continue;
      const depth = proj.reduce((acc, p) => acc + p.depth, 0) / 4;
      this.renderQueue.push({
        kind: 'poly',
        depth,
        pts: proj.map((p) => [p.sx, p.sy]),
        fill,
        stroke,
        width: 1.2,
        alpha,
      });
    }
  }

  drawSurfaceMesh3D(
    fn: (x: number, y: number) => number,
    range:
      | [number, number]
      | { xMin: number; xMax: number; yMin: number; yMax: number },
    steps = 18,
    opts: {
      colorFn?: (z: number, x: number, y: number) => string;
      wireframe?: boolean;
      alpha?: number;
      zClamp?: number;
    } = {}
  ): void {
    const xMin = Array.isArray(range) ? range[0] : range.xMin;
    const xMax = Array.isArray(range) ? range[1] : range.xMax;
    const yMin = Array.isArray(range) ? range[0] : range.yMin;
    const yMax = Array.isArray(range) ? range[1] : range.yMax;
    const n = Math.max(4, Math.min(48, Math.floor(steps)));
    const zLimit = opts.zClamp ?? 8;
    const alpha = opts.alpha ?? 0.72;
    const wireframe = opts.wireframe ?? true;

    const grid: Array<Array<{ world: Vec3; proj: ProjectedPoint }>> = [];
    for (let i = 0; i <= n; i++) {
      const row: Array<{ world: Vec3; proj: ProjectedPoint }> = [];
      const x = xMin + ((xMax - xMin) * i) / n;
      for (let j = 0; j <= n; j++) {
        const y = yMin + ((yMax - yMin) * j) / n;
        const rawZ = fn(x, y);
        const z = clamp(Number.isFinite(rawZ) ? rawZ : 0, -zLimit, zLimit);
        const world: Vec3 = [x, y, z];
        row.push({ world, proj: this.project(world) });
      }
      grid.push(row);
    }

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const c00 = grid[i][j];
        const c10 = grid[i + 1][j];
        const c11 = grid[i + 1][j + 1];
        const c01 = grid[i][j + 1];
        if (
          !c00.proj.visible ||
          !c10.proj.visible ||
          !c11.proj.visible ||
          !c01.proj.visible
        ) {
          continue;
        }

        const cx =
          (c00.world[0] + c10.world[0] + c11.world[0] + c01.world[0]) * 0.25;
        const cy =
          (c00.world[1] + c10.world[1] + c11.world[1] + c01.world[1]) * 0.25;
        const cz =
          (c00.world[2] + c10.world[2] + c11.world[2] + c01.world[2]) * 0.25;
        const depth =
          (c00.proj.depth +
            c10.proj.depth +
            c11.proj.depth +
            c01.proj.depth) *
          0.25;

        const d1 = vecSub(c11.world, c00.world) as Vec3;
        const d2 = vecSub(c01.world, c10.world) as Vec3;
        const rawN = cross3(d1, d2);
        const nLen = Math.hypot(rawN[0], rawN[1], rawN[2]);
        let shade = 0.72;
        if (nLen > 1e-6) {
          const nx = rawN[0] / nLen;
          const ny = rawN[1] / nLen;
          const nz = rawN[2] / nLen;
          const lDot = Math.abs(nx * 0.45 + ny * 0.35 + nz * 0.82);
          shade = 0.42 + 0.58 * clamp(lDot, 0, 1);
        }
        const zNorm = clamp(cz / Math.max(1, zLimit), -1, 1);
        const t = Math.abs(zNorm);
        let fill: string;
        let strokeColor: string;
        if (opts.colorFn) {
          fill = opts.colorFn(cz, cx, cy);
          strokeColor = cz >= 0 ? this.palette.primary : this.palette.accent;
        } else if (cz >= 0) {
          const r = Math.round((24 + t * 72) * shade + (this.palette.mode === 'light' ? 35 : 0));
          const g = Math.round((130 + t * 72) * shade + (this.palette.mode === 'light' ? 35 : 0));
          const b = Math.round((186 + t * 44) * shade + (this.palette.mode === 'light' ? 28 : 0));
          fill = `rgba(${Math.min(255, r)}, ${Math.min(255, g)}, ${Math.min(255, b)}, 0.78)`;
          strokeColor = `rgba(125, 211, 252, ${this.palette.mode === 'dark' ? 0.24 : 0.3})`;
        } else {
          const r = Math.round((178 + t * 68) * shade + (this.palette.mode === 'light' ? 32 : 0));
          const g = Math.round((62 + (1 - t) * 44) * shade + (this.palette.mode === 'light' ? 22 : 0));
          const b = Math.round((68 + (1 - t) * 32) * shade + (this.palette.mode === 'light' ? 22 : 0));
          fill = `rgba(${Math.min(255, r)}, ${Math.min(255, g)}, ${Math.min(255, b)}, 0.76)`;
          strokeColor = `rgba(252, 165, 165, ${this.palette.mode === 'dark' ? 0.24 : 0.3})`;
        }

        this.renderQueue.push({
          kind: 'poly',
          depth,
          pts: [
            [c00.proj.sx, c00.proj.sy],
            [c10.proj.sx, c10.proj.sy],
            [c11.proj.sx, c11.proj.sy],
            [c01.proj.sx, c01.proj.sy],
          ],
          fill,
          stroke: wireframe ? strokeColor : undefined,
          width: 0.65,
          alpha,
        });
      }
    }
  }

  drawPoint3D(
    p: Vec3,
    opts: { radius?: number; color?: string; stroke?: string; label?: string } = {}
  ): void {
    const proj = this.project(p);
    if (!proj.visible) return;
    this.renderQueue.push({
      kind: 'point',
      depth: proj.depth,
      p: [proj.sx, proj.sy],
      radius: opts.radius ?? 5,
      color: opts.color ?? this.palette.primary,
      stroke: opts.stroke,
      label: opts.label,
    });
  }

  drawLabel3D(
    p: Vec3,
    text: string,
    opts: { color?: string; font?: string } = {}
  ): void {
    const proj = this.project(p);
    if (!proj.visible) return;
    this.renderQueue.push({
      kind: 'label',
      depth: proj.depth - 0.01,
      p: [proj.sx, proj.sy],
      text,
      color: opts.color ?? this.palette.text,
      font: opts.font ?? '600 12px system-ui, -apple-system, sans-serif',
    });
  }

  drawHandles(): void {
    this.shouldDrawHandles = true;
  }

  private renderHandlesOverlay(ctx: CanvasRenderingContext2D): void {
    const layouts = this.computeHandleLayouts();
    if (layouts.length === 0) return;

    const isDark = this.palette.mode === 'dark';
    const isActiveItem = (id: string) =>
      this.activeHandle?.id === id || this.hoveredHandleId === id;

    layouts.sort((a, b) => {
      const aAct = isActiveItem(a.handle.id) ? 1 : 0;
      const bAct = isActiveItem(b.handle.id) ? 1 : 0;
      if (aAct !== bAct) return aAct - bAct;
      return b.depth - a.depth;
    });

    // Pass 1: subtle tether lines and true anchor dots for fanned handles
    for (const item of layouts) {
      if (!item.fanned) continue;
      const color = item.handle.color ?? this.palette.primary;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(item.anchorX, item.anchorY);
      ctx.lineTo(item.sx, item.sy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
      ctx.beginPath();
      ctx.arc(item.anchorX, item.anchorY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Pass 2: high-contrast grip halo + knob
    for (const item of layouts) {
      const h = item.handle;
      const active = isActiveItem(h.id);
      const color = h.color ?? (active ? this.palette.secondary : this.palette.primary);
      const radius = active ? 8.5 : 6.5;

      ctx.save();
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, active ? 15 : 11, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = active ? 0.34 : 0.16;
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = isDark ? '#ffffff' : '#0f172a';
      ctx.lineWidth = active ? 2.4 : 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Pass 3: collision-avoiding rounded pill labels
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    const padEdge = 6;
    const labelFont = '600 11.5px system-ui, -apple-system, sans-serif';
    const labelH = 20;

    const overlaps = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number }
    ) =>
      !(
        a.x + a.w + 3 < b.x ||
        b.x + b.w + 3 < a.x ||
        a.y + a.h + 3 < b.y ||
        b.y + b.h + 3 < a.y
      );

    for (const item of layouts) {
      const text = item.handle.label;
      if (!text) continue;
      const active = isActiveItem(item.handle.id);
      const color = item.handle.color ?? this.palette.primary;

      ctx.save();
      ctx.font = labelFont;
      const measuredW =
        typeof ctx.measureText === 'function'
          ? ctx.measureText(text).width
          : text.length * 7;
      const pillW = measuredW + 12;

      const off = active ? 13 : 11;
      const candidates: Array<[number, number]> = [
        [item.sx + off, item.sy - labelH - off * 0.35],
        [item.sx + off, item.sy + off * 0.35],
        [item.sx - off - pillW, item.sy - labelH - off * 0.35],
        [item.sx - off - pillW, item.sy + off * 0.35],
        [item.sx - pillW * 0.5, item.sy - labelH - off - 2],
        [item.sx - pillW * 0.5, item.sy + off + 2],
        [item.sx + off + 14, item.sy - labelH * 0.5],
        [item.sx - off - pillW - 14, item.sy - labelH * 0.5],
      ];

      let bestRect = {
        x: clamp(candidates[0][0], padEdge, Math.max(padEdge, this.width - pillW - padEdge)),
        y: clamp(candidates[0][1], padEdge, Math.max(padEdge, this.height - labelH - padEdge)),
        w: pillW,
        h: labelH,
      };
      let bestScore = Infinity;

      for (let ci = 0; ci < candidates.length; ci++) {
        const cx = clamp(candidates[ci][0], padEdge, Math.max(padEdge, this.width - pillW - padEdge));
        const cy = clamp(candidates[ci][1], padEdge, Math.max(padEdge, this.height - labelH - padEdge));
        const rect = { x: cx, y: cy, w: pillW, h: labelH };
        let score = ci * 0.5;
        for (const p of placed) {
          if (overlaps(rect, p)) score += 100;
        }
        for (const other of layouts) {
          const dotRect = { x: other.sx - 8, y: other.sy - 8, w: 16, h: 16 };
          if (overlaps(rect, dotRect)) score += other === item ? 40 : 25;
        }
        if (score < bestScore) {
          bestScore = score;
          bestRect = rect;
          if (score < 1) break;
        }
      }

      placed.push(bestRect);

      ctx.fillStyle = isDark
        ? 'rgba(13, 17, 23, 0.84)'
        : 'rgba(255, 255, 255, 0.92)';
      ctx.strokeStyle = active
        ? color
        : isDark
          ? 'rgba(148, 163, 184, 0.35)'
          : 'rgba(15, 23, 42, 0.2)';
      ctx.lineWidth = active ? 1.5 : 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bestRect.x, bestRect.y, bestRect.w, bestRect.h, 6);
      } else {
        ctx.rect(bestRect.x, bestRect.y, bestRect.w, bestRect.h);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? color : this.palette.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bestRect.x + 6, bestRect.y + bestRect.h * 0.5);
      ctx.restore();
    }
  }

  render(): void {
    const ctx = this.ctx;
    if (!ctx) {
      this.renderQueue = [];
      return;
    }

    this.renderQueue.sort((a, b) => b.depth - a.depth);
    for (const item of this.renderQueue) {
      ctx.save();
      if (item.kind === 'line') {
        ctx.globalAlpha = item.alpha;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
        if (item.dashed) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(item.a[0], item.a[1]);
        ctx.lineTo(item.b[0], item.b[1]);
        ctx.stroke();
      } else if (item.kind === 'arrow') {
        ctx.globalAlpha = item.alpha;
        ctx.strokeStyle = item.color;
        ctx.fillStyle = item.color;
        ctx.lineWidth = item.width;
        ctx.lineCap = 'round';
        const dx = item.b[0] - item.a[0];
        const dy = item.b[1] - item.a[1];
        const len = Math.hypot(dx, dy);
        if (len < 1e-3) {
          ctx.beginPath();
          ctx.arc(item.a[0], item.a[1], 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const angle = Math.atan2(dy, dx);
          const hs = Math.min(item.headSize, Math.max(4, len * 0.45));
          ctx.beginPath();
          ctx.moveTo(item.a[0], item.a[1]);
          ctx.lineTo(
            item.b[0] - Math.cos(angle) * hs * 0.65,
            item.b[1] - Math.sin(angle) * hs * 0.65
          );
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(item.b[0], item.b[1]);
          ctx.lineTo(
            item.b[0] - hs * Math.cos(angle - Math.PI / 7),
            item.b[1] - hs * Math.sin(angle - Math.PI / 7)
          );
          ctx.lineTo(
            item.b[0] - hs * Math.cos(angle + Math.PI / 7),
            item.b[1] - hs * Math.sin(angle + Math.PI / 7)
          );
          ctx.closePath();
          ctx.fill();
          if (item.label) {
            ctx.font = '600 12px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(item.label, item.b[0] + 12, item.b[1] - 10);
          }
        }
      } else if (item.kind === 'poly') {
        ctx.globalAlpha = item.alpha;
        ctx.beginPath();
        ctx.moveTo(item.pts[0][0], item.pts[0][1]);
        for (let i = 1; i < item.pts.length; i++) {
          ctx.lineTo(item.pts[i][0], item.pts[i][1]);
        }
        ctx.closePath();
        if (item.fill) {
          ctx.fillStyle = item.fill;
          ctx.fill();
        }
        if (item.stroke) {
          ctx.strokeStyle = item.stroke;
          ctx.lineWidth = item.width;
          ctx.stroke();
        }
      } else if (item.kind === 'point') {
        ctx.beginPath();
        ctx.arc(item.p[0], item.p[1], item.radius, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        if (item.stroke) {
          ctx.strokeStyle = item.stroke;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        if (item.label) {
          ctx.fillStyle = this.palette.text;
          ctx.font = '600 12px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(item.label, item.p[0] + item.radius + 4, item.p[1] - 2);
        }
      } else if (item.kind === 'label') {
        ctx.fillStyle = item.color;
        ctx.font = item.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.text, item.p[0], item.p[1]);
      }
      ctx.restore();
    }
    this.renderQueue = [];
    if (this.shouldDrawHandles && this.handles.length > 0) {
      this.renderHandlesOverlay(ctx);
    }
    this.shouldDrawHandles = false;
  }

  flush(): void {
    this.render();
  }

  toDataURL(): string {
    if (this.renderQueue.length > 0) {
      this.render();
    }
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

  exportPNG(filename = 'linear-algebra-lab-3d.png'): void {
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
    this.renderQueue = [];
    if (this.canvas.parentElement === this.host) {
      this.host.removeChild(this.canvas);
    }
  }
}
