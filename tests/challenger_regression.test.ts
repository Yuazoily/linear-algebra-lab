import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PART1_CHAPTERS } from '../src/chapters/part1';
import { PART2_CHAPTERS } from '../src/chapters/part2';
import {
  angleBetween,
  cross3,
  determinant,
  eigen2x2,
  eigenSymmetric,
  eigenSymmetric3x3,
  fourSubspaces,
  gramSchmidtWithSteps,
  inverse,
  leastSquares,
  matIdentity,
  matMaxAbsDiff,
  matMul,
  matShape,
  matTranspose,
  matVecMul,
  matZeros,
  norm,
  normalize,
  pca2D,
  project,
  rank,
  rrefWithSteps,
  solveLinearSystem,
  svd,
} from '../src/core/linalg';
import type {
  ChallengeValidation,
  ChapterModule,
  Mat,
  VecN,
} from '../src/core/types';
import { createChapterUIHelpers } from '../src/ui/controls';

const ALL_CHAPTERS: ChapterModule[] = [...PART1_CHAPTERS, ...PART2_CHAPTERS];

function expectOrthoAndRecon(A: Mat, tol = 1e-6): void {
  const { rows: m, cols: n } = matShape(A);
  const s = svd(A);
  expect(matMaxAbsDiff(matMul(matTranspose(s.U), s.U), matIdentity(m))).toBeLessThan(tol);
  expect(matMaxAbsDiff(matMul(matTranspose(s.V), s.V), matIdentity(n))).toBeLessThan(tol);
  expect(matMaxAbsDiff(matMul(matMul(s.U, s.Sigma), s.Vt), A)).toBeLessThan(tol);
}

describe('Gate 2 Challenger — Pathological & Boundary Linalg Probes', () => {
  it('handles near-singular 3x3 and ill-conditioned Hilbert matrices (3x3..6x6)', () => {
    const nearSing: Mat = [
      [1, 2, 3],
      [2, 4, 6 + 1e-8],
      [3, 6 + 1e-8, 9],
    ];
    expect(Number.isFinite(determinant(nearSing))).toBe(true);
    expect(Number.isFinite(rrefWithSteps(nearSing).rank)).toBe(true);
    expectOrthoAndRecon(nearSing, 1e-6);

    for (const n of [3, 4, 5, 6]) {
      const H: Mat = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => 1 / (i + j + 1))
      );
      const eig = eigenSymmetric(H);
      expect(matMaxAbsDiff(matMul(matTranspose(eig.Q), eig.Q), matIdentity(n))).toBeLessThan(1e-6);
      expect(matMaxAbsDiff(matMul(H, eig.Q), matMul(eig.Q, eig.D))).toBeLessThan(1e-6);
      expectOrthoAndRecon(H, 1e-6);
    }
  });

  it('handles repeated symmetric eigenvalues in 3x3 and 16x16 Jacobi', () => {
    const Q3 = gramSchmidtWithSteps([
      [1, 2, -1],
      [0, 1, 1],
      [1, 0, 1],
    ]).qMatrix;
    const D3: Mat = [
      [5, 0, 0],
      [0, 5, 0],
      [0, 0, 2],
    ];
    const A3 = matMul(matMul(Q3, D3), matTranspose(Q3));
    const eig3 = eigenSymmetric3x3(A3);
    expect(matMaxAbsDiff(matMul(matTranspose(eig3.Q), eig3.Q), matIdentity(3))).toBeLessThan(1e-7);
    expect(matMaxAbsDiff(matMul(A3, eig3.Q), matMul(eig3.Q, eig3.D))).toBeLessThan(1e-7);
    expect(eig3.eigenvalues[0]).toBeCloseTo(5, 6);
    expect(eig3.eigenvalues[1]).toBeCloseTo(5, 6);
    expect(eig3.eigenvalues[2]).toBeCloseTo(2, 6);

    const vecs16: VecN[] = Array.from({ length: 16 }, (_, i) => {
      const v = new Array<number>(16).fill(0);
      v[i] = 1;
      v[(i + 1) % 16] = 0.5;
      v[(i + 3) % 16] = -0.3;
      return v;
    });
    const Q16 = gramSchmidtWithSteps(vecs16).qMatrix;
    const diagVals = [5, 5, 5, 5, 2, 2, 2, 2, 0, 0, 0, 0, -3, -3, -3, -3];
    const D16 = matZeros(16, 16);
    for (let i = 0; i < 16; i++) D16[i][i] = diagVals[i];
    const A16 = matMul(matMul(Q16, D16), matTranspose(Q16));
    const eig16 = eigenSymmetric(A16);
    expect(matMaxAbsDiff(matMul(matTranspose(eig16.Q), eig16.Q), matIdentity(16))).toBeLessThan(1e-6);
    expect(matMaxAbsDiff(matMul(A16, eig16.Q), matMul(eig16.Q, eig16.D))).toBeLessThan(1e-6);
    for (let i = 0; i < 16; i++) {
      expect(eig16.eigenvalues[i]).toBeCloseTo(diagVals[i], 5);
    }
  });

  it('handles rectangular 5x2 / 2x5 SVD, zero-norm vectors, rank-0 matrices, and collinear least-squares x_i = c', () => {
    const rects: Mat[] = [
      [
        [1, 2],
        [3, 4],
        [-1, 5],
        [2, -3],
        [0, 1],
      ],
      [
        [1, 2],
        [2, 4],
        [-1, -2],
        [3, 6],
        [0, 0],
      ],
      matZeros(5, 2),
      [
        [1, -2, 3, 0, 4],
        [2, 1, -1, 5, -2],
      ],
      [
        [1, 2, 3, 4, 5],
        [2, 4, 6, 8, 10],
      ],
      matZeros(2, 5),
    ];
    for (const A of rects) {
      expectOrthoAndRecon(A, 1e-6);
      expect(svd(A).rank).toBe(rank(A));
    }

    expect(normalize([0, 0, 0])).toEqual([0, 0, 0]);
    expect(project([1, 2, 3], [0, 0, 0])).toEqual([0, 0, 0]);
    expect(angleBetween([0, 0], [1, 2])).toBe(0);
    expect(cross3([0, 0, 0], [1, 2, 3])).toEqual([0, 0, 0]);

    const z34 = matZeros(3, 4);
    const subZ = fourSubspaces(z34);
    expect(subZ.rank).toBe(0);
    expect(subZ.nullSpace.length).toBe(4);
    expect(subZ.leftNullSpace.length).toBe(3);

    const rZero = rrefWithSteps([
      [-0, 1],
      [-0, -0],
    ]);
    for (const row of rZero.rrefA) {
      for (const v of row) expect(Object.is(v, -0)).toBe(false);
    }
    const invZero = inverse([
      [1, -0],
      [-0, 1],
    ]);
    expect(invZero).not.toBeNull();
    for (const row of invZero!) {
      for (const v of row) expect(Object.is(v, -0)).toBe(false);
    }

    // Collinear least-squares x_i = c (design matrix rank-deficient)
    const Acol: Mat = [
      [1, 2],
      [1, 2],
      [1, 2],
      [1, 2],
    ];
    const bcol = [1, 3, 5, 7];
    const ls = leastSquares(Acol, bcol);
    expect(ls.isFullColRank).toBe(false);
    expect(Number.isFinite(ls.residualNorm)).toBe(true);
    expect(Number.isFinite(ls.rSquared)).toBe(true);
    expect(norm(matVecMul(matTranspose(Acol), ls.residual))).toBeLessThan(1e-9);
    for (const p of ls.projection) expect(p).toBeCloseTo(4, 9);

    const solZ = solveLinearSystem(matZeros(3, 3), [0, 0, 0]);
    expect(solZ.consistent).toBe(true);
    expect(solZ.solutionType).toBe('infinite');

    const pcaSame = pca2D([
      [2, 3],
      [2, 3],
      [2, 3],
    ]);
    expect(Number.isFinite(pcaSame.explainedVarianceRatio[0])).toBe(true);
    expect(Number.isFinite(pcaSame.explainedVarianceRatio[1])).toBe(true);
  });

  it('REGRESSION: svd(A, tol) must reconstruct A accurately even when a singular value lies in [1e-13, tol]', () => {
    // Reproduces bug in src/core/linalg.ts: svd() keeps singularValues[i] >= 1e-13 in Sigma
    // while skipping seedU/seedV for singularValues[i] <= tol, causing sign/basis mismatch.
    const tallOrSquare: Mat = [
      [0, 1],
      [-0.05, 0],
    ];
    const s1 = svd(tallOrSquare, 0.1);
    expect(matMaxAbsDiff(matMul(matTranspose(s1.U), s1.U), matIdentity(2))).toBeLessThan(1e-9);
    expect(matMaxAbsDiff(matMul(matTranspose(s1.V), s1.V), matIdentity(2))).toBeLessThan(1e-9);
    expect(matMaxAbsDiff(matMul(matMul(s1.U, s1.Sigma), s1.Vt), tallOrSquare)).toBeLessThan(1e-6);

    const wide: Mat = [
      [1, 0, 0, 0, 0],
      [0, 0, -0.05, 0, 0],
    ];
    const s2 = svd(wide, 0.1);
    expect(matMaxAbsDiff(matMul(matTranspose(s2.U), s2.U), matIdentity(2))).toBeLessThan(1e-9);
    expect(matMaxAbsDiff(matMul(matTranspose(s2.V), s2.V), matIdentity(5))).toBeLessThan(1e-9);
    expect(matMaxAbsDiff(matMul(matMul(s2.U, s2.Sigma), s2.Vt), wide)).toBeLessThan(1e-6);
  });

  it('REGRESSION: eigen2x2 avoids catastrophic cancellation in trace^2 - 4*det for large near-repeated diagonals', () => {
    // Reproduces bug in src/core/linalg.ts: trace*trace - 4*det cancels to -8 on [[1e8, 0], [0, 1e8 + 1e-3]],
    // misclassifying real eigenvalues as complex conjugate pair.
    const A: Mat = [
      [1e8, 0],
      [0, 1e8 + 1e-3],
    ];
    const res = eigen2x2(A);
    expect(res.isComplex).toBe(false);
    expect(res.discriminant).toBeGreaterThanOrEqual(0);
    expect(res.realPairs.length).toBe(2);
    expect(res.eigenvalues[0].re).toBeCloseTo(1e8 + 1e-3, 2);
    expect(res.eigenvalues[1].re).toBeCloseTo(1e8, 2);
  });
});

// ============================================================
// All 24 Micro-Challenges Solvability Verification
// ============================================================

function createMock2DContext(): Record<string, unknown> {
  const base: Record<string, unknown> = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    createImageData: (w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
    }),
    measureText: (txt: string) => ({ width: txt.length * 7 }),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => {};
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  });
}

class MockClassList {
  private set = new Set<string>();
  add(...tokens: string[]): void { for (const t of tokens) this.set.add(t); }
  remove(...tokens: string[]): void { for (const t of tokens) this.set.delete(t); }
  toggle(token: string, force?: boolean): boolean {
    if (force === undefined) {
      if (this.set.has(token)) { this.set.delete(token); return false; }
      this.set.add(token); return true;
    }
    if (force) this.set.add(token); else this.set.delete(token);
    return force;
  }
  contains(token: string): boolean { return this.set.has(token); }
}

class MockElement {
  tagName: string;
  id = '';
  className = '';
  classList = new MockClassList();
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  private _text = '';
  private _innerHTML = '';
  type = '';
  value = '';
  min = '';
  max = '';
  step = '';
  checked = false;
  hidden = false;
  open = false;
  htmlFor = '';
  href = '';
  download = '';
  title = '';
  width = 800;
  height = 560;
  private ctx2d: Record<string, unknown> | null = null;

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }
  get textContent(): string { return this._text; }
  set textContent(v: string) { this._text = String(v); }
  get innerHTML(): string { return this._innerHTML; }
  set innerHTML(v: string) {
    this._innerHTML = String(v);
    if (v === '') this.children = [];
  }
  appendChild<T extends MockElement>(child: T): T {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  removeChild<T extends MockElement>(child: T): T {
    const idx = this.children.indexOf(child);
    if (idx >= 0) { this.children.splice(idx, 1); child.parentNode = null; }
    return child;
  }
  setAttribute(name: string, value: string): void { this.attributes[name] = String(value); }
  removeAttribute(name: string): void { delete this.attributes[name]; }
  addEventListener(type: string, cb: (...args: unknown[]) => void): void {
    let set = this.listeners.get(type);
    if (!set) { set = new Set(); this.listeners.set(type, set); }
    set.add(cb);
  }
  removeEventListener(type: string, cb: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(cb);
  }
  dispatchEvent(type: string, eventObj: Record<string, unknown>): void {
    const handlers = this.listeners.get(type);
    if (handlers) {
      for (const cb of handlers) cb({ type, target: this, preventDefault: () => {}, ...eventObj });
    }
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 560, right: 800, bottom: 560 };
  }
  getContext(kind: string): Record<string, unknown> | null {
    if (this.tagName === 'CANVAS' && kind === '2d') {
      if (!this.ctx2d) this.ctx2d = createMock2DContext();
      return this.ctx2d;
    }
    return null;
  }
  toDataURL(): string { return 'data:image/png;base64,iVBORw0KGgo='; }
  setPointerCapture(): void {}
  hasPointerCapture(): boolean { return false; }
  releasePointerCapture(): void {}
  querySelectorAll(tag: string): MockElement[] {
    const target = tag.toUpperCase();
    const out: MockElement[] = [];
    const walk = (el: MockElement) => {
      for (const c of el.children) {
        if (c.tagName === target) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
}

function setInputValue(el: MockElement, val: string): void {
  el.value = val;
  el.dispatchEvent('input', {});
  el.dispatchEvent('change', {});
}

function dragCanvasWorld(
  canvas: MockElement,
  fromWorld: [number, number],
  toWorld: [number, number],
  scale: number,
  center: [number, number] = [0, 0]
): void {
  const toScreen = (wx: number, wy: number) => ({
    clientX: 400 + (wx - center[0]) * scale,
    clientY: 280 - (wy - center[1]) * scale,
  });
  const p0 = toScreen(fromWorld[0], fromWorld[1]);
  const p1 = toScreen(toWorld[0], toWorld[1]);
  canvas.dispatchEvent('pointerdown', { button: 0, pointerId: 1, ...p0 });
  canvas.dispatchEvent('pointermove', { button: 0, pointerId: 1, shiftKey: false, ...p1 });
  canvas.dispatchEvent('pointerup', { button: 0, pointerId: 1, ...p1 });
}

describe('Gate 2 Challenger — All 24 Micro-Challenges Start Non-Passing & Are Solvable', () => {
  const originalGlobals: Record<string, unknown> = {};
  const globalKeys = [
    'document',
    'window',
    'ResizeObserver',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'devicePixelRatio',
  ] as const;

  beforeEach(() => {
    for (const key of globalKeys) {
      originalGlobals[key] = (globalThis as Record<string, unknown>)[key];
    }
    const g = globalThis as Record<string, unknown>;
    g.document = {
      documentElement: new MockElement('html'),
      body: new MockElement('body'),
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    };
    g.window = {
      devicePixelRatio: 1,
      location: { hash: '' },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.devicePixelRatio = 1;
    let rafId = 1;
    g.requestAnimationFrame = () => rafId++;
    g.cancelAnimationFrame = () => {};
  });

  afterEach(() => {
    const g = globalThis as Record<string, unknown>;
    for (const key of globalKeys) {
      if (originalGlobals[key] === undefined) delete g[key];
      else g[key] = originalGlobals[key];
    }
  });

  function mountChapter(id: string) {
    const ch = ALL_CHAPTERS.find((c) => c.id === id)!;
    const canvasHost = new MockElement('div');
    const controlsHost = new MockElement('div');
    const mathHost = new MockElement('div');
    let lastValidation: ChallengeValidation | null = null;
    const instance = ch.mount({
      canvasHost: canvasHost as unknown as HTMLElement,
      controlsHost: controlsHost as unknown as HTMLElement,
      mathHost: mathHost as unknown as HTMLElement,
      theme: 'dark',
      ui: createChapterUIHelpers(),
      onChallengeUpdate(s) {
        lastValidation = s.validation;
      },
    });
    return {
      instance,
      getLastValidation: () => lastValidation,
      findInputByAria: (substr: string) =>
        controlsHost
          .querySelectorAll('input')
          .find((el) => (el.attributes['aria-label'] ?? '').includes(substr)),
      findInputByLabelText: (substr: string) => {
        const label = controlsHost
          .querySelectorAll('label')
          .find((l) => l.textContent.includes(substr));
        if (!label) return undefined;
        return controlsHost.querySelectorAll('input').find((i) => i.id === label.htmlFor);
      },
      getCanvas: () => canvasHost.querySelectorAll('canvas')[0],
    };
  }

  it('solves all 24 challenges across ch1..ch8 starting from deterministic non-passing states', () => {
    expect(ALL_CHAPTERS.reduce((s, c) => s + c.challenges.length, 0)).toBe(24);

    // Ch1
    {
      const m = mountChapter('ch1');
      m.instance.startChallenge('target-combo');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByLabelText('系数 c₁')!, '3');
      setInputValue(m.findInputByLabelText('系数 c₂')!, '2');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('rank1-collapse');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('v₂ [1]')!, '2');
      setInputValue(m.findInputByAria('v₂ [2]')!, '0.5');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('orthogonal-pair');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('v₂ [1]')!, '0');
      setInputValue(m.findInputByAria('v₂ [2]')!, '1.5');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch2
    {
      const m = mountChapter('ch2');
      m.instance.startChallenge('match-rot90');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,1]')!, '0');
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,2]')!, '-1');
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [2,1]')!, '1');
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [2,2]')!, '0');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('build-shear');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,2]')!, '2');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('involution');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,1]')!, '-1');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch3
    {
      const m = mountChapter('ch3');
      m.instance.startChallenge('target-det-4');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A [1,1]')!, '2');
      setInputValue(m.findInputByAria('矩阵 A [2,2]')!, '2');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('flip-orientation');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A [1,1]')!, '-1.5');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('rank1-collapse');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A [2,2]')!, '0');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch4
    {
      const m = mountChapter('ch4');
      m.instance.startChallenge('make-consistent');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('向量 b [2]')!, '4');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('nullspace-dim-1');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A [2,2]')!, '0');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('unique-2-1');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('向量 b [1]')!, '2');
      setInputValue(m.findInputByAria('向量 b [2]')!, '1');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch5
    {
      const m = mountChapter('ch5');
      m.instance.startChallenge('ch5-r2');
      expect(m.getLastValidation()?.passed).toBe(false);
      const c5 = m.getCanvas();
      dragCanvasWorld(c5, [-2.5, 2.0], [-2.5, 0], 58);
      dragCanvasWorld(c5, [-1.2, -1.8], [-1.2, 0], 58);
      dragCanvasWorld(c5, [0.0, 2.2], [0.0, 0], 58);
      dragCanvasWorld(c5, [1.3, -1.9], [1.3, 0], 58);
      dragCanvasWorld(c5, [2.5, 1.5], [2.5, 0], 58);
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch5-flat');
      expect(m.getLastValidation()?.passed).toBe(false);
      dragCanvasWorld(c5, [-2.5, -2.2], [-2.5, 0], 58);
      dragCanvasWorld(c5, [-1.0, -1.0], [-1.0, 0], 58);
      dragCanvasWorld(c5, [1.2, 1.1], [1.2, 0], 58);
      dragCanvasWorld(c5, [2.5, 2.4], [2.5, 0], 58);
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch5-ortho');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('输入向量 v2 [1]')!, '0');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch6
    {
      const m = mountChapter('ch6');
      m.instance.startChallenge('ch6-lock');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByLabelText('扫描角 θ')!, '45');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch6-complex');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('变换矩阵 A [1,1]')!, '0');
      setInputValue(m.findInputByAria('变换矩阵 A [2,2]')!, '0');
      setInputValue(m.findInputByAria('变换矩阵 A [1,2]')!, '-1');
      setInputValue(m.findInputByAria('变换矩阵 A [2,1]')!, '1');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch6-target-eigs');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('变换矩阵 A [1,1]')!, '3');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch7
    {
      const m = mountChapter('ch7');
      m.instance.startChallenge('ch7-saddle');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByLabelText('a₁₂ (交叉耦合项)')!, '1.5');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch7-psd');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByLabelText('a₁₁')!, '1');
      setInputValue(m.findInputByLabelText('a₁₂')!, '1');
      setInputValue(m.findInputByLabelText('a₂₂')!, '1');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch7-nd');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByLabelText('a₁₁')!, '-2');
      setInputValue(m.findInputByLabelText('a₂₂')!, '-1');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }

    // Ch8
    {
      const m = mountChapter('ch8');
      m.instance.startChallenge('ch8-cond');
      expect(m.getLastValidation()?.passed).toBe(false);
      setInputValue(m.findInputByAria('矩阵 A [1,1]')!, '3');
      setInputValue(m.findInputByAria('矩阵 A [2,2]')!, '0.5');
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch8-compress');
      expect(m.getLastValidation()?.passed).toBe(false);
      const kSlider = m.findInputByLabelText('保留奇异值秩 k')!;
      for (let k = 1; k <= 8; k++) {
        setInputValue(kSlider, String(k));
        if (m.instance.getChallengeValidation()?.passed) break;
      }
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);

      m.instance.startChallenge('ch8-pca');
      expect(m.getLastValidation()?.passed).toBe(false);
      const c8 = m.getCanvas();
      const isoPts: [number, number][] = [
        [-2.0, 0.0], [-1.4, 1.4], [0.0, 2.0], [1.4, 1.4], [2.0, 0.0],
        [1.4, -1.4], [0.0, -2.0], [-1.4, -1.4], [-0.6, 0.5], [0.6, -0.5],
      ];
      isoPts.forEach(([x, y]) => {
        dragCanvasWorld(c8, [x, y], [x, 0.1 * y], 66);
      });
      expect(m.instance.getChallengeValidation()?.passed).toBe(true);
      m.instance.destroy();
    }
  });
});

// ============================================================
// Interactive Dragging Regressions (Ch 2, Ch 4, Ch 7)
// ============================================================

function project3DForTest(
  p: [number, number, number],
  cam: { yaw: number; pitch: number; distance: number; target?: [number, number, number]; fovDeg?: number },
  width = 800,
  height = 560
): { clientX: number; clientY: number } {
  const target = cam.target ?? [0, 0, 0];
  const fovDeg = cam.fovDeg ?? 46;
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const camPos: [number, number, number] = [
    target[0] + cam.distance * cp * cy,
    target[1] + cam.distance * cp * sy,
    target[2] + cam.distance * sp,
  ];
  const fRaw = [target[0] - camPos[0], target[1] - camPos[1], target[2] - camPos[2]];
  const fLen = Math.hypot(fRaw[0], fRaw[1], fRaw[2]);
  const forward: [number, number, number] = [fRaw[0] / fLen, fRaw[1] / fLen, fRaw[2] / fLen];
  const rRaw = [
    forward[1] * 1 - forward[2] * 0,
    forward[2] * 0 - forward[0] * 1,
    forward[0] * 0 - forward[1] * 0,
  ];
  const rLen = Math.hypot(rRaw[0], rRaw[1], rRaw[2]);
  const right: [number, number, number] = [rRaw[0] / rLen, rRaw[1] / rLen, rRaw[2] / rLen];
  const uRaw = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const uLen = Math.hypot(uRaw[0], uRaw[1], uRaw[2]);
  const up: [number, number, number] = [uRaw[0] / uLen, uRaw[1] / uLen, uRaw[2] / uLen];

  const rel: [number, number, number] = [p[0] - camPos[0], p[1] - camPos[1], p[2] - camPos[2]];
  const depth = rel[0] * forward[0] + rel[1] * forward[1] + rel[2] * forward[2];
  const xCam = rel[0] * right[0] + rel[1] * right[1] + rel[2] * right[2];
  const yCam = rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2];
  const focal = (Math.min(width, height) * 0.5) / Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
  return {
    clientX: width * 0.5 + (xCam / depth) * focal,
    clientY: height * 0.5 - (yCam / depth) * focal,
  };
}

function dragCanvasScreen(
  canvas: MockElement,
  from: { clientX: number; clientY: number },
  to: { clientX: number; clientY: number },
  shiftKey = false
): void {
  canvas.dispatchEvent('pointerdown', { button: 0, pointerId: 1, ...from });
  canvas.dispatchEvent('pointermove', { button: 0, pointerId: 1, shiftKey, ...to });
  canvas.dispatchEvent('pointerup', { button: 0, pointerId: 1, ...to });
}

describe('Interactive Vector Dragging Regressions (Ch 2, Ch 4, Ch 7)', () => {
  const originalGlobals: Record<string, unknown> = {};
  const globalKeys = [
    'document',
    'window',
    'ResizeObserver',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'devicePixelRatio',
  ] as const;

  let rafCallbacks: Array<(ts: number) => void>;

  beforeEach(() => {
    for (const key of globalKeys) {
      originalGlobals[key] = (globalThis as Record<string, unknown>)[key];
    }
    rafCallbacks = [];
    const g = globalThis as Record<string, unknown>;
    g.document = {
      documentElement: new MockElement('html'),
      body: new MockElement('body'),
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    };
    g.window = {
      devicePixelRatio: 1,
      location: { hash: '' },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.devicePixelRatio = 1;
    let rafId = 1;
    g.requestAnimationFrame = (cb: (ts: number) => void) => {
      rafCallbacks.push(cb);
      return rafId++;
    };
    g.cancelAnimationFrame = () => {};
  });

  afterEach(() => {
    const g = globalThis as Record<string, unknown>;
    for (const key of globalKeys) {
      if (originalGlobals[key] === undefined) delete g[key];
      else g[key] = originalGlobals[key];
    }
  });

  function mountChapter(id: string) {
    const ch = ALL_CHAPTERS.find((c) => c.id === id)!;
    const canvasHost = new MockElement('div');
    const controlsHost = new MockElement('div');
    const mathHost = new MockElement('div');
    let lastValidation: ChallengeValidation | null = null;
    const instance = ch.mount({
      canvasHost: canvasHost as unknown as HTMLElement,
      controlsHost: controlsHost as unknown as HTMLElement,
      mathHost: mathHost as unknown as HTMLElement,
      theme: 'dark',
      ui: createChapterUIHelpers(),
      onChallengeUpdate(s) {
        lastValidation = s.validation;
      },
    });
    return {
      instance,
      canvasHost,
      controlsHost,
      mathHost,
      getLastValidation: () => lastValidation,
      findInputByAria: (substr: string) =>
        controlsHost
          .querySelectorAll('input')
          .find((el) => (el.attributes['aria-label'] ?? '').includes(substr)),
      findInputByLabelText: (substr: string) => {
        const label = controlsHost
          .querySelectorAll('label')
          .find((l) => l.textContent.includes(substr));
        if (!label) return undefined;
        return controlsHost.querySelectorAll('input').find((i) => i.id === label.htmlFor);
      },
      getCanvas: () => {
        const canvases = canvasHost.querySelectorAll('canvas');
        return canvases[canvases.length - 1];
      },
    };
  }

  it('Ch 2: allows dragging (AB)e₁ and (BA)e₁ in ab-ba mode and dragging T(e₁) while single preset animation is active', () => {
    const m = mountChapter('ch2');
    const c = m.getCanvas();

    // Switch to ab-ba mode via non-commute preset, advance animation to end (A=[[0,-1],[1,0]], B=[[1,1.5],[0,1]])
    m.instance.applyPreset('non-commute');
    // Flush rAF ticks past 1800ms
    if (rafCallbacks.length > 0) {
      const cb1 = rafCallbacks.shift()!;
      cb1(0);
      if (rafCallbacks.length > 0) {
        const cb2 = rafCallbacks.shift()!;
        cb2(2000);
      }
    }

    // AB = [[0,-1],[1,1.5]] => (AB)e1 = [0, 1]; BA = [[1.5,-1],[1,0]] => (BA)e1 = [1.5, 1]
    const a11Before = Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,1]')!.value);
    const a21Before = Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [2,1]')!.value);
    dragCanvasWorld(c, [0, 1], [1.0, 2.0], 64);
    const a11After = Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,1]')!.value);
    const a21After = Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [2,1]')!.value);
    expect(a11After).not.toBeCloseTo(a11Before, 2);
    expect(a21After).not.toBeCloseTo(a21Before, 2);

    // Drag (BA)e1 using current BA = B*A
    const b11 = Number(m.findInputByAria('复合矩阵 B (用于 AB vs BA) [1,1]')!.value);
    const b12 = Number(m.findInputByAria('复合矩阵 B (用于 AB vs BA) [1,2]')!.value);
    const b21 = Number(m.findInputByAria('复合矩阵 B (用于 AB vs BA) [2,1]')!.value);
    const b22 = Number(m.findInputByAria('复合矩阵 B (用于 AB vs BA) [2,2]')!.value);
    const baE1X = b11 * a11After + b12 * a21After;
    const baE1Y = b21 * a11After + b22 * a21After;
    dragCanvasWorld(c, [baE1X, baE1Y], [baE1X + 0.8, baE1Y - 0.6], 64);
    expect(Number(m.findInputByAria('复合矩阵 B (用于 AB vs BA) [1,1]')!.value)).not.toBeCloseTo(b11, 2);

    // Single mode: apply preset (starts animation) and drag immediately before animation ends
    m.instance.applyPreset('rot-90');
    // First rAF frame at t=0 sets displayA to I = [[1,0],[0,1]]
    if (rafCallbacks.length > 0) {
      const cb = rafCallbacks.shift()!;
      cb(0);
    }
    dragCanvasWorld(c, [1, 0], [2, 1], 64);
    expect(Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [1,1]')!.value)).toBeCloseTo(2, 1);
    expect(Number(m.findInputByAria('矩阵 A = [T(e₁)  T(e₂)] [2,1]')!.value)).toBeCloseTo(1, 1);

    m.instance.destroy();
  });

  it('Ch 4: dragging vector b solves make-consistent in 2D mode and updates b in 3D mode', () => {
    const m = mountChapter('ch4');

    // 2D mode challenge
    m.instance.startChallenge('make-consistent');
    expect(m.instance.getChallengeValidation()?.passed).toBe(false);
    const c2d = m.getCanvas();
    // Ch 4 2D scale is 52; drag b from [2, 1] to [2, 4]
    dragCanvasWorld(c2d, [2, 1], [2, 4], 52);
    expect(m.instance.getChallengeValidation()?.passed).toBe(true);

    // 3D mode: apply unique-3d preset (b = [2, -1, 6], x* = [1, 2, -1]) and drag b handle
    m.instance.applyPreset('unique-3d');
    const c3d = m.getCanvas();
    const cam4 = { yaw: Math.PI * 0.16, pitch: 0.38, distance: 15.5, target: [0, 0, 1.2] as [number, number, number] };
    const bStart = project3DForTest([2, -1, 6], cam4);
    const bBeforeZ = Number(m.findInputByAria('向量 b [3]')!.value);
    dragCanvasScreen(c3d, bStart, { clientX: bStart.clientX, clientY: bStart.clientY + 60 }, true);
    const bAfterZ = Number(m.findInputByAria('向量 b [3]')!.value);
    expect(bAfterZ).not.toBeCloseTo(bBeforeZ, 1);

    // Dragging x* ([1, 2, -1] in unique-3d) updates b = A * x* instead of orbiting
    m.instance.applyPreset('unique-3d');
    const c3dX = m.getCanvas();
    const xStart = project3DForTest([1, 2, -1], cam4);
    const bBeforeX1 = Number(m.findInputByAria('向量 b [1]')!.value);
    const bBeforeX2 = Number(m.findInputByAria('向量 b [2]')!.value);
    const bBeforeX3 = Number(m.findInputByAria('向量 b [3]')!.value);
    dragCanvasScreen(c3dX, xStart, { clientX: xStart.clientX + 45, clientY: xStart.clientY - 35 }, false);
    const bDelta = Math.hypot(
      Number(m.findInputByAria('向量 b [1]')!.value) - bBeforeX1,
      Number(m.findInputByAria('向量 b [2]')!.value) - bBeforeX2,
      Number(m.findInputByAria('向量 b [3]')!.value) - bBeforeX3
    );
    expect(bDelta).toBeGreaterThan(0.1);

    // inconsistent-parallel: a1 = a2 = a3 = [1, 1, 1] fan out into distinct clickable offsets
    m.instance.applyPreset('inconsistent-parallel');
    const c3dFan = m.getCanvas();
    const anchor = project3DForTest([1, 1, 1], cam4);
    const fanR3 = 16; // 3 stacked handles => min(22, 13 + (3 - 2) * 3)
    const a1Pt = { clientX: anchor.clientX, clientY: anchor.clientY - fanR3 };
    dragCanvasScreen(c3dFan, a1Pt, { clientX: a1Pt.clientX + 55, clientY: a1Pt.clientY }, false);
    expect(Number(m.findInputByAria('矩阵 A [1,1]')!.value)).not.toBeCloseTo(1, 1);

    // After a1 moves away, a2 & a3 remain stacked as a 2-handle cluster (fanR = 13, a2 at -pi/2)
    const a2Pt = { clientX: anchor.clientX, clientY: anchor.clientY - 13 };
    dragCanvasScreen(c3dFan, a2Pt, { clientX: a2Pt.clientX, clientY: a2Pt.clientY + 45 }, false);
    expect(Number(m.findInputByAria('矩阵 A [3,2]')!.value)).not.toBeCloseTo(1, 1);

    m.instance.destroy();
  });

  it('Ch 7: dragging lambda2 vertically passes ch7-saddle and dragging q1 rotates theta', () => {
    const m = mountChapter('ch7');
    const c3d = m.getCanvas();
    const cam7 = { yaw: Math.PI * 0.25, pitch: 0.44, distance: 11.4, target: [0, 0, 0.35] as [number, number, number] };

    // Start ch7-saddle: A = diag(1, 1) => lambda1 = 1, lambda2 = 1, angleDeg = 0
    m.instance.startChallenge('ch7-saddle');
    expect(m.instance.getChallengeValidation()?.passed).toBe(false);

    // Drag lambda2 handle at q2=[0,1], z=1 downward (Shift+drag moves Z directly)
    const l2Start = project3DForTest([0, 1, 1], cam7);
    dragCanvasScreen(c3d, l2Start, { clientX: l2Start.clientX, clientY: l2Start.clientY + 120 }, true);
    expect(m.instance.getChallengeValidation()?.passed).toBe(true);

    // Drag q1 handle at [1.8, 0, 0.02] to rotated position [1.8*cos45, 1.8*sin45, 0.02]
    const thetaBefore = Number(m.findInputByLabelText('主轴旋转角 θ')!.value);
    const q1Start = project3DForTest([1.8, 0, 0.02], cam7);
    const q1End = project3DForTest([1.8 * Math.SQRT1_2, 1.8 * Math.SQRT1_2, 0.02], cam7);
    dragCanvasScreen(c3d, q1Start, q1End, false);
    const thetaAfter = Number(m.findInputByLabelText('主轴旋转角 θ')!.value);
    expect(Math.abs(thetaAfter - thetaBefore)).toBeGreaterThan(10);

    m.instance.destroy();
  });
});
