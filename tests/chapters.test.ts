import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ch3Determinant } from '../src/chapters/ch3_determinant';
import { PART1_CHAPTERS } from '../src/chapters/part1';
import { PART2_CHAPTERS } from '../src/chapters/part2';
import type {
  ChallengeValidation,
  ChapterMountContext,
  ChapterModule,
} from '../src/core/types';
import { createChapterUIHelpers } from '../src/ui/controls';

const ALL_CHAPTERS: ChapterModule[] = [...PART1_CHAPTERS, ...PART2_CHAPTERS];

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
  add(...tokens: string[]): void {
    for (const t of tokens) this.set.add(t);
  }
  remove(...tokens: string[]): void {
    for (const t of tokens) this.set.delete(t);
  }
  toggle(token: string, force?: boolean): boolean {
    if (force === undefined) {
      if (this.set.has(token)) {
        this.set.delete(token);
        return false;
      }
      this.set.add(token);
      return true;
    }
    if (force) {
      this.set.add(token);
    } else {
      this.set.delete(token);
    }
    return force;
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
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

  // Input/canvas/anchor fields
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

  get textContent(): string {
    return this._text;
  }

  set textContent(v: string) {
    this._text = String(v);
  }

  get innerHTML(): string {
    return this._innerHTML;
  }

  set innerHTML(v: string) {
    this._innerHTML = String(v);
    if (v === '') {
      this.children = [];
    }
  }

  appendChild<T extends MockElement>(child: T): T {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild<T extends MockElement>(child: T): T {
    const idx = this.children.indexOf(child);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = String(value);
  }

  removeAttribute(name: string): void {
    delete this.attributes[name];
  }

  addEventListener(type: string, cb: (...args: unknown[]) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
  }

  removeEventListener(type: string, cb: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  click(): void {
    const handlers = this.listeners.get('click');
    if (handlers) {
      for (const cb of handlers) cb({ type: 'click', target: this });
    }
  }

  getBoundingClientRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
    right: number;
    bottom: number;
  } {
    return {
      left: 0,
      top: 0,
      width: 800,
      height: 560,
      right: 800,
      bottom: 560,
    };
  }

  getContext(kind: string): Record<string, unknown> | null {
    if (this.tagName === 'CANVAS' && kind === '2d') {
      if (!this.ctx2d) {
        this.ctx2d = createMock2DContext();
      }
      return this.ctx2d;
    }
    return null;
  }

  toDataURL(): string {
    return 'data:image/png;base64,iVBORw0KGgo=';
  }

  setPointerCapture(): void {}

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

describe('All 8 Chapter Modules — Metadata, Lifecycle, Presets & Challenges', () => {
  const originalGlobals: Record<string, unknown> = {};
  const globalKeys = [
    'document',
    'window',
    'ResizeObserver',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'devicePixelRatio',
  ] as const;

  let activeRafIds: Set<number>;
  let nextRafId: number;

  beforeEach(() => {
    for (const key of globalKeys) {
      originalGlobals[key] = (globalThis as Record<string, unknown>)[key];
    }

    activeRafIds = new Set<number>();
    nextRafId = 1;

    const body = new MockElement('body');
    const docEl = new MockElement('html');

    const mockDocument = {
      documentElement: docEl,
      body,
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
    };

    const mockWindow = {
      devicePixelRatio: 1,
      location: { hash: '' },
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    class MockResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    const g = globalThis as Record<string, unknown>;
    g.document = mockDocument;
    g.window = mockWindow;
    g.ResizeObserver = MockResizeObserver;
    g.devicePixelRatio = 1;
    g.requestAnimationFrame = (_cb: (ts: number) => void) => {
      const id = nextRafId++;
      activeRafIds.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number) => {
      activeRafIds.delete(id);
    };
  });

  afterEach(() => {
    const g = globalThis as Record<string, unknown>;
    for (const key of globalKeys) {
      if (originalGlobals[key] === undefined) {
        delete g[key];
      } else {
        g[key] = originalGlobals[key];
      }
    }
  });

  it('exports exactly 8 sequential chapters ch1..ch8 with valid metadata, presets, and micro-challenges', () => {
    expect(ALL_CHAPTERS).toHaveLength(8);
    expect(ALL_CHAPTERS.map((c) => c.id)).toEqual([
      'ch1',
      'ch2',
      'ch3',
      'ch4',
      'ch5',
      'ch6',
      'ch7',
      'ch8',
    ]);
    expect(ALL_CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    for (const ch of ALL_CHAPTERS) {
      expect(ch.title.trim().length).toBeGreaterThan(0);
      expect(ch.titleEn.trim().length).toBeGreaterThan(0);
      expect(ch.subtitle.trim().length).toBeGreaterThan(0);
      expect(ch.tags.length).toBeGreaterThan(0);
      expect(ch.presets.length).toBeGreaterThanOrEqual(3);
      expect(ch.challenges.length).toBeGreaterThanOrEqual(2);
      expect(ch.challenges.length).toBeLessThanOrEqual(3);

      for (const p of ch.presets) {
        expect(p.id.trim().length).toBeGreaterThan(0);
        expect(p.label.trim().length).toBeGreaterThan(0);
        expect(p.description.trim().length).toBeGreaterThan(0);
      }
      for (const mc of ch.challenges) {
        expect(mc.id.trim().length).toBeGreaterThan(0);
        expect(mc.title.trim().length).toBeGreaterThan(0);
        expect(mc.prompt.trim().length).toBeGreaterThan(0);
        expect(mc.hint.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it.each(ALL_CHAPTERS.map((ch) => [ch.id, ch] as const))(
    '%s mounts, applies all presets, enforces non-passing initial challenges, switches themes, exports PNG, and cancels animations on destroy',
    (_id, ch) => {
      const canvasHost = new MockElement('div');
      const controlsHost = new MockElement('div');
      const mathHost = new MockElement('div');

      const updates: Array<{
        activeChallengeId: string | null;
        validation: ChallengeValidation | null;
      }> = [];

      const ctx: ChapterMountContext = {
        canvasHost: canvasHost as unknown as HTMLElement,
        controlsHost: controlsHost as unknown as HTMLElement,
        mathHost: mathHost as unknown as HTMLElement,
        theme: 'dark',
        ui: createChapterUIHelpers(),
        onChallengeUpdate(status) {
          updates.push(status);
        },
      };

      const instance = ch.mount(ctx);

      expect(canvasHost.querySelectorAll('canvas').length).toBeGreaterThanOrEqual(1);
      expect(controlsHost.children.length).toBeGreaterThan(0);
      expect(mathHost.innerHTML.trim().length).toBeGreaterThan(0);

      // Apply every preset
      for (const preset of ch.presets) {
        instance.applyPreset(preset.id);
        expect(mathHost.innerHTML.trim().length).toBeGreaterThan(0);
      }

      // Start every challenge and verify immediate non-passing initial state
      for (const challenge of ch.challenges) {
        const beforeCount = updates.length;
        instance.startChallenge(challenge.id);
        expect(updates.length).toBeGreaterThan(beforeCount);
        const latest = updates[updates.length - 1];
        expect(latest.activeChallengeId).toBe(challenge.id);
        expect(latest.validation).not.toBeNull();
        expect(latest.validation!.passed).toBe(false);
        expect(latest.validation!.feedback.trim().length).toBeGreaterThan(0);

        const current = instance.getChallengeValidation();
        expect(current).not.toBeNull();
        expect(current!.passed).toBe(false);
      }

      // Exit challenge
      instance.startChallenge(null);
      const cleared = updates[updates.length - 1];
      expect(cleared.activeChallengeId).toBeNull();
      expect(cleared.validation).toBeNull();
      expect(instance.getChallengeValidation()).toBeNull();

      // Theme, resize, exportPNG
      instance.setTheme('light');
      instance.setTheme('dark');
      instance.resize();
      instance.exportPNG(`${ch.id}-test.png`);

      // Destroy cancels any active animation frames
      instance.destroy();
      expect(activeRafIds.size).toBe(0);
    }
  );

  it('ch3_determinant regression: switches to 3D mode via segmented control and handles singular collapse cleanly', () => {
    const canvasHost = new MockElement('div');
    const controlsHost = new MockElement('div');
    const mathHost = new MockElement('div');

    const instance = ch3Determinant.mount({
      canvasHost: canvasHost as unknown as HTMLElement,
      controlsHost: controlsHost as unknown as HTMLElement,
      mathHost: mathHost as unknown as HTMLElement,
      theme: 'dark',
      ui: createChapterUIHelpers(),
      onChallengeUpdate: () => {},
    });

    const buttons = controlsHost.querySelectorAll('button');
    const btn3d = buttons.find((b) => b.dataset.value === '3d');
    expect(btn3d).toBeDefined();

    // Switch to 3D mode
    btn3d!.click();
    expect(canvasHost.querySelectorAll('canvas').length).toBeGreaterThanOrEqual(1);
    expect(mathHost.innerHTML).toContain('katex');

    // Apply singular collapse preset (det = 0, rank = 1) while mounted, then switch to 3D again
    instance.applyPreset('singular-collapse');
    expect(mathHost.innerHTML).toContain('katex');
    btn3d!.click();
    expect(canvasHost.querySelectorAll('canvas').length).toBeGreaterThanOrEqual(1);

    instance.destroy();
    expect(activeRafIds.size).toBe(0);
  });
});
