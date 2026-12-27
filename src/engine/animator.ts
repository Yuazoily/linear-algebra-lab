import type { Mat, VecN } from '../core/types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec(a: VecN, b: VecN, t: number): VecN {
  const len = Math.min(a.length, b.length);
  const out = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    out[i] = a[i] + (b[i] - a[i]) * t;
  }
  return out;
}

export function lerpMat(a: Mat, b: Mat, t: number): Mat {
  return a.map((row, i) => row.map((v, j) => v + (b[i][j] - v) * t));
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export class Animator {
  private rafId: number | null = null;
  private running = false;
  private destroyed = false;

  tween(
    durationMs: number,
    onUpdate: (progress: number, dt: number) => void,
    onComplete?: () => void
  ): void {
    this.cancel();
    if (this.destroyed) return;

    if (durationMs <= 0) {
      onUpdate(1, 0);
      onComplete?.();
      return;
    }

    if (typeof requestAnimationFrame === 'undefined') {
      onUpdate(1, durationMs);
      onComplete?.();
      return;
    }

    this.running = true;
    let startTime: number | null = null;
    let lastTime: number | null = null;

    const tick = (now: number) => {
      if (!this.running || this.destroyed) return;
      if (startTime === null) {
        startTime = now;
        lastTime = now;
      }
      const elapsed = now - startTime;
      const dt = now - (lastTime ?? now);
      lastTime = now;
      const progress = clamp(elapsed / durationMs, 0, 1);
      onUpdate(progress, dt);

      if (progress >= 1) {
        this.running = false;
        this.rafId = null;
        onComplete?.();
        return;
      }

      if (typeof requestAnimationFrame !== 'undefined') {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.running = false;
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  cancel(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }

  destroy(): void {
    this.destroyed = true;
    this.cancel();
  }
}
