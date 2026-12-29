import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PART1_CHAPTERS } from '../src/chapters/part1';
import { PART2_CHAPTERS } from '../src/chapters/part2';
import {
  createDomTranslator,
  getChapterCopy,
  LOCALE_STORAGE_KEY,
  loadStoredLocale,
  saveLocale,
  UI_COPY,
} from '../src/core/i18n';
import {
  createProgressStore,
  PROGRESS_STORAGE_KEY,
  type StorageLike,
} from '../src/core/progress';
import {
  buildShareHash,
  buildShareUrl,
  decodeShareState,
  encodeShareState,
  parseLocationHash,
  parseShareFromLocation,
} from '../src/core/share';
import type {
  ChapterModule,
  ChapterShareState,
} from '../src/core/types';
import {
  detectWebMRecordingSupport,
  recordCanvasToWebM,
} from '../src/engine/recorder';
import { createChapterUIHelpers } from '../src/ui/controls';

const ALL_CHAPTERS: ChapterModule[] = [...PART1_CHAPTERS, ...PART2_CHAPTERS];
const CHAPTER_IDS = ALL_CHAPTERS.map((c) => c.id);

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

function createThrowingStorage(): StorageLike {
  return {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
}

// --- Lightweight Mock DOM for chapter mount & DOM translator tests ---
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
    if (force) this.set.add(token);
    else this.set.delete(token);
    return force;
  }
  contains(token: string): boolean {
    return this.set.has(token);
  }
}

class MockTextNode {
  nodeType = 3;
  nodeValue: string;
  parentNode: MockElement | null = null;
  constructor(text: string) {
    this.nodeValue = text;
  }
}

class MockElement {
  nodeType = 1;
  tagName: string;
  id = '';
  className = '';
  classList = new MockClassList();
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  childNodes: Array<MockElement | MockTextNode> = [];
  parentNode: MockElement | null = null;
  parentElement: MockElement | null = null;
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

  get textContent(): string {
    return this._text;
  }
  set textContent(v: string) {
    this._text = String(v);
    this.childNodes = this._text ? [new MockTextNode(this._text)] : [];
    for (const n of this.childNodes) {
      if (n instanceof MockTextNode) n.parentNode = this;
    }
  }
  get innerHTML(): string {
    return this._innerHTML;
  }
  set innerHTML(v: string) {
    this._innerHTML = String(v);
    if (v === '') {
      this.children = [];
      this.childNodes = [];
    }
  }
  appendChild<T extends MockElement | MockTextNode>(child: T): T {
    if (child instanceof MockElement) {
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
    } else {
      child.parentNode = this;
    }
    this.childNodes.push(child);
    return child;
  }
  removeChild<T extends MockElement>(child: T): T {
    const idx = this.children.indexOf(child);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      child.parentNode = null;
      child.parentElement = null;
    }
    const nIdx = this.childNodes.indexOf(child);
    if (nIdx >= 0) this.childNodes.splice(nIdx, 1);
    return child;
  }
  getAttribute(name: string): string | null {
    return name in this.attributes ? this.attributes[name] : null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes[name] = String(value);
  }
  removeAttribute(name: string): void {
    delete this.attributes[name];
  }
  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }
  closest(selector: string): MockElement | null {
    let cur: MockElement | null = this;
    while (cur) {
      if (selector.startsWith('.') && cur.classList.contains(selector.slice(1))) {
        return cur;
      }
      if (cur.tagName === selector.toUpperCase()) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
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
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 800, height: 560, right: 800, bottom: 560 };
  }
  getContext(kind: string): Record<string, unknown> | null {
    if (this.tagName === 'CANVAS' && kind === '2d') {
      if (!this.ctx2d) {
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
        this.ctx2d = new Proxy(base, {
          get: (t, p) => (p in t ? t[p as string] : () => {}),
          set: (t, p, v) => {
            t[p as string] = v;
            return true;
          },
        });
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

describe('URL Share State — Codec, Parsing & All 8 Chapter Round-Trips', () => {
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

  it('encodes/decodes compact share states and rejects malformed or oversized inputs', () => {
    const sample: ChapterShareState = {
      mode: '3d',
      A: [
        [1.234567, -2.5],
        [0, -0],
      ],
      label: '正交对',
      ok: true,
    };
    const encoded = encodeShareState(sample);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = decodeShareState(encoded);
    expect(decoded).toEqual({
      mode: '3d',
      A: [
        [1.2346, -2.5],
        [0, 0],
      ],
      label: '正交对',
      ok: true,
    });

    // Reject malformed payloads silently
    expect(decodeShareState('')).toBeNull();
    expect(decodeShareState('!!!not-base64!!!')).toBeNull();
    expect(decodeShareState('a'.repeat(9000))).toBeNull();
    // Valid base64url of an array (not plain object) must be rejected
    expect(decodeShareState(encodeShareState([1, 2, 3] as unknown as ChapterShareState))).toBeNull();

    // Parse #ch2?s=... and #ch2&s=... and ?ch=ch4&s=...
    const hashQ = buildShareHash('ch2', sample);
    expect(hashQ.startsWith('#ch2?s=')).toBe(true);
    expect(parseLocationHash(hashQ, CHAPTER_IDS)).toEqual({
      chapterId: 'ch2',
      state: decoded,
    });
    expect(parseLocationHash(`#ch2&s=${encoded}`, CHAPTER_IDS)).toEqual({
      chapterId: 'ch2',
      state: decoded,
    });
    expect(parseLocationHash('#ch99?s=invalid!!!', CHAPTER_IDS)).toEqual({
      chapterId: null,
      state: null,
    });
    expect(parseLocationHash('#ch3?s=invalid!!!', CHAPTER_IDS)).toEqual({
      chapterId: 'ch3',
      state: null,
    });
    expect(parseShareFromLocation(`?ch=ch4&s=${encoded}`, '', CHAPTER_IDS)).toEqual({
      chapterId: 'ch4',
      state: decoded,
    });
    const builtUrl = buildShareUrl('https://example.com/lab/#old', 'ch2', sample);
    expect(builtUrl).toBe(`https://example.com/lab/${hashQ}`);
  });

  const CUSTOM_STATES: Record<string, ChapterShareState> = {
    ch1: {
      mode: '3d',
      v1: [1.5, -2, 0.5],
      v2: [0, 2.5, -1],
      v3: [-1, 1, 2],
      c1: 1.5,
      c2: -0.5,
      c3: 2,
      showSpan: false,
      showComponents: false,
    },
    ch2: {
      viewMode: 'ab-ba',
      A: [
        [0, -1],
        [1, 0],
      ],
      B: [
        [1, 2],
        [0, 1],
      ],
      morphT: 0.6,
      showOriginalGrid: false,
      showUnitSquare: false,
      elemStep: 0,
    },
    ch3: {
      mode: '3d',
      mat3: [
        [1, 0.5, -0.5],
        [0, 2, 1],
        [0.5, 0, 1.5],
      ],
      showOrientationArc: false,
    },
    ch4: {
      dim: 2,
      A: [
        [2, 1],
        [1, -1],
      ],
      b: [3, 0],
      stepIndex: 1,
      showSubspaces: false,
      showPlanesOrLines: true,
    },
    ch5: {
      mode: 'gs',
      fitModel: 'quadratic',
      showResiduals: false,
      points: [
        [-2, -1],
        [0, 0.5],
        [2, 2],
      ],
      gsDim: 3,
      gsVecs2D: [
        [1, 2],
        [-1, 1],
      ],
      gsVecs3D: [
        [1, 0, 1],
        [0, 2, 0],
        [1, 1, 2],
      ],
      gsStep: 2,
      gsShowOrthonormal: false,
    },
    ch6: {
      viewMode: 'diag',
      matrix: [
        [3, 1],
        [1, 2],
      ],
      thetaDeg: 135,
      pureRotEnabled: false,
      rotPhiDeg: 45,
      diagProgress: 1.5,
    },
    ch7: {
      editMode: 'spectral',
      a11: 1,
      a12: 0.5,
      a22: 2,
      lambda1: 2.5,
      lambda2: -1.5,
      angleDeg: 30,
      showContoursOnPlane: false,
      showContourInset: false,
    },
    ch8: {
      tab: 'compress',
      matrix: [
        [2, 0.5],
        [-0.5, 1.5],
      ],
      svdStepProgress: 1.25,
      imageKey: 'wave',
      rankK: 9,
      pcaPoints: [
        [-2, -1],
        [0, 0],
        [2, 1],
      ],
      showPcaProj: false,
    },
  };

  it.each(ALL_CHAPTERS.map((ch) => [ch.id, ch] as const))(
    '%s round-trips share state through URL encoding and survives malformed/out-of-bounds payloads',
    (id, ch) => {
      const mountOne = () =>
        ch.mount({
          canvasHost: new MockElement('div') as unknown as HTMLElement,
          controlsHost: new MockElement('div') as unknown as HTMLElement,
          mathHost: new MockElement('div') as unknown as HTMLElement,
          theme: 'dark',
          ui: createChapterUIHelpers(),
          onChallengeUpdate: () => {},
        });

      const a = mountOne();
      expect(typeof a.getShareState).toBe('function');
      expect(typeof a.applyShareState).toBe('function');

      const target = CUSTOM_STATES[id];
      a.applyShareState!(target);
      const serialized = a.getShareState!();
      const encoded = encodeShareState(serialized);
      const parsed = parseLocationHash(buildShareHash(id, decodeShareState(encoded)), CHAPTER_IDS);
      expect(parsed.chapterId).toBe(id);
      expect(parsed.state).not.toBeNull();

      const b = mountOne();
      b.applyShareState!(parsed.state!);
      expect(b.getShareState!()).toEqual(serialized);

      // Verify key target fields survived cleanly
      for (const [k, v] of Object.entries(target)) {
        if (id === 'ch7' && (k === 'a11' || k === 'a12' || k === 'a22')) {
          // spectral mode derives a11/a12/a22 from lambda1/lambda2/angleDeg
          continue;
        }
        expect(b.getShareState!()[k]).toEqual(v);
      }

      // Malformed & out-of-bounds stress test: must not throw or produce NaN/Infinity
      b.applyShareState!({
        mode: 'invalid-mode',
        viewMode: 'invalid',
        editMode: 'invalid',
        tab: 'invalid',
        dim: 99,
        gsDim: 5,
        A: [[999, NaN], ['x', Infinity]],
        B: 'not-a-matrix',
        matrix: [[999, -999]],
        mat3: [[1, 2]],
        b: [999, -999, 1, 2, 3],
        v1: [999, -999, NaN],
        c1: 999,
        c2: -999,
        morphT: 42,
        stepIndex: 999,
        rankK: 999,
        thetaDeg: -999,
        diagProgress: 999,
        lambda1: 999,
        lambda2: -999,
        angleDeg: 999,
        points: [[999, -999]],
        pcaPoints: 'bad',
        showSpan: 'not-bool',
        showContoursOnPlane: 123,
      });

      const afterBad = b.getShareState!();
      const checkFinite = (val: unknown): void => {
        if (typeof val === 'number') {
          expect(Number.isFinite(val)).toBe(true);
        } else if (Array.isArray(val)) {
          val.forEach(checkFinite);
        }
      };
      Object.values(afterBad).forEach(checkFinite);

      a.destroy();
      b.destroy();
    }
  );
});

describe('Micro-Challenge Progress Store Persistence', () => {
  it('persists completions across reloads, deduplicates, ignores corrupt data, and resets cleanly', () => {
    const storage = createMemoryStorage();
    const store1 = createProgressStore(ALL_CHAPTERS, storage);

    expect(store1.getTotalProgress()).toEqual({ completed: 0, total: 24 });
    expect(store1.markCompleted('ch1', 'target-combo')).toBe(true);
    expect(store1.markCompleted('ch1', 'target-combo')).toBe(false); // dedupe
    expect(store1.markCompleted('ch1', 'nonexistent')).toBe(false); // invalid id
    expect(store1.markCompleted('ch99', 'target-combo')).toBe(false);

    expect(store1.markCompleted('ch1', 'rank1-collapse')).toBe(true);
    expect(store1.markCompleted('ch1', 'orthogonal-pair')).toBe(true);
    expect(store1.getChapterProgress('ch1').allDone).toBe(true);
    expect(store1.getTotalProgress()).toEqual({ completed: 3, total: 24 });

    // Reload in a fresh store instance
    const store2 = createProgressStore(ALL_CHAPTERS, storage);
    expect(store2.isCompleted('ch1', 'target-combo')).toBe(true);
    expect(store2.getChapterProgress('ch1')).toMatchObject({
      chapterId: 'ch1',
      completed: 3,
      total: 3,
      allDone: true,
    });
    expect(store2.getTotalProgress()).toEqual({ completed: 3, total: 24 });

    // Reset clears both memory and storage
    store2.resetAll();
    expect(store2.getTotalProgress()).toEqual({ completed: 0, total: 24 });
    expect(storage.store.has(PROGRESS_STORAGE_KEY)).toBe(false);

    // Corrupt JSON / wrong schema / unknown IDs handled safely
    storage.setItem(PROGRESS_STORAGE_KEY, '{corrupt json');
    const store3 = createProgressStore(ALL_CHAPTERS, storage);
    expect(store3.getTotalProgress()).toEqual({ completed: 0, total: 24 });

    storage.setItem(
      PROGRESS_STORAGE_KEY,
      JSON.stringify({ v: 1, completed: { ch1: ['target-combo', 'bogus'], ch99: ['x'] } })
    );
    const store4 = createProgressStore(ALL_CHAPTERS, storage);
    expect(store4.getTotalProgress()).toEqual({ completed: 1, total: 24 });
    expect(store4.isCompleted('ch1', 'target-combo')).toBe(true);

    // Throwing storage falls back to in-memory cleanly
    const throwingStore = createProgressStore(ALL_CHAPTERS, createThrowingStorage());
    expect(throwingStore.markCompleted('ch2', 'match-rot90')).toBe(true);
    expect(throwingStore.getTotalProgress().completed).toBe(1);
    throwingStore.resetAll();
    expect(throwingStore.getTotalProgress().completed).toBe(0);
  });
});

describe('Bilingual i18n & DOM Translator', () => {
  it('persists locale cleanly and defaults to zh on invalid or unavailable storage', () => {
    const storage = createMemoryStorage();
    expect(loadStoredLocale(storage)).toBe('zh');
    saveLocale('en', storage);
    expect(storage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(loadStoredLocale(storage)).toBe('en');
    storage.setItem(LOCALE_STORAGE_KEY, 'fr');
    expect(loadStoredLocale(storage)).toBe('zh');
    expect(loadStoredLocale(createThrowingStorage())).toBe('zh');
    expect(() => saveLocale('en', createThrowingStorage())).not.toThrow();
  });

  it('provides complete English chapter metadata for all 8 chapters, presets, and challenges', () => {
    expect(UI_COPY.en.brandTitle).toBeTruthy();
    expect(UI_COPY.zh.brandTitle).toBeTruthy();
    for (const ch of ALL_CHAPTERS) {
      const en = getChapterCopy(ch, 'en');
      const zh = getChapterCopy(ch, 'zh');
      expect(zh.title).toBe(ch.title);
      expect(en.title).not.toBe('');
      expect(en.shortTitle).not.toBe('');
      expect(en.subtitle).not.toBe('');
      expect(Object.keys(en.presets).length).toBe(ch.presets.length);
      expect(Object.keys(en.challenges).length).toBe(ch.challenges.length);
      for (const p of ch.presets) {
        expect(en.presets[p.id]?.label).toBeTruthy();
        expect(en.presets[p.id]?.description).toBeTruthy();
      }
      for (const c of ch.challenges) {
        expect(en.challenges[c.id]?.title).toBeTruthy();
        expect(en.challenges[c.id]?.prompt).toBeTruthy();
        expect(en.challenges[c.id]?.hint).toBeTruthy();
      }
      expect(en.intuition?.headline).toBeTruthy();
      expect(en.intuition?.keyPoints.length).toBe(ch.intuition?.keyPoints.length);
    }
  });

  it('translates control labels to English, restores verbatim Chinese, and never mutates KaTeX subtrees', () => {
    const translator = createDomTranslator();
    const container = new MockElement('div');

    const title = new MockElement('h4');
    title.textContent = '空间维度与显示';
    container.appendChild(title);

    const input = new MockElement('input');
    input.value = '系数 c₁';
    input.setAttribute('aria-label', '矩阵 A [1,1]');
    container.appendChild(input);

    const katex = new MockElement('span');
    katex.classList.add('katex');
    const katexText = new MockElement('span');
    katexText.textContent = '空间维度与显示';
    katex.appendChild(katexText);
    container.appendChild(katex);

    translator.apply(container as unknown as HTMLElement, 'en');
    translator.applyToAria(container as unknown as HTMLElement, 'en');

    expect((title.childNodes[0] as MockTextNode).nodeValue).toBe('Dimensions & Display');
    expect(input.value).toBe('系数 c₁');
    expect(input.getAttribute('aria-label')).toBe('Matrix A [1,1]');
    expect((katexText.childNodes[0] as MockTextNode).nodeValue).toBe('空间维度与显示');

    // Toggle back to Chinese restores verbatim
    translator.apply(container as unknown as HTMLElement, 'zh');
    translator.applyToAria(container as unknown as HTMLElement, 'zh');

    expect((title.childNodes[0] as MockTextNode).nodeValue).toBe('空间维度与显示');
    expect(input.getAttribute('aria-label')).toBe('矩阵 A [1,1]');
  });
});

describe('WebM Canvas Recorder — Capability Detection & Lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('detects unsupported environments and picks best WebM codec when supported', () => {
    expect(detectWebMRecordingSupport({ canvas: null, MediaRecorder: undefined }).supported).toBe(false);
    expect(
      detectWebMRecordingSupport({
        canvas: {},
        MediaRecorder: class {} as unknown as typeof MediaRecorder,
      }).supported
    ).toBe(false);
    expect(
      detectWebMRecordingSupport({
        canvas: { captureStream: () => ({}) },
        MediaRecorder: undefined,
      }).supported
    ).toBe(false);

    const unsupportedCodec = Object.assign(class {}, {
      isTypeSupported: () => false,
    }) as unknown as typeof MediaRecorder;
    expect(
      detectWebMRecordingSupport({
        canvas: { captureStream: () => ({}) },
        MediaRecorder: unsupportedCodec,
      })
    ).toMatchObject({ supported: false, mimeType: null, reason: 'no-webm-codec' });

    const vp8Only = Object.assign(class {}, {
      isTypeSupported: (mime: string) => mime === 'video/webm;codecs=vp8',
    }) as unknown as typeof MediaRecorder;
    expect(
      detectWebMRecordingSupport({
        canvas: { captureStream: () => ({}) },
        MediaRecorder: vp8Only,
      })
    ).toEqual({ supported: true, mimeType: 'video/webm;codecs=vp8' });

    const noIsType = class {} as unknown as typeof MediaRecorder;
    expect(
      detectWebMRecordingSupport({
        canvas: { captureStream: () => ({}) },
        MediaRecorder: noIsType,
      })
    ).toEqual({ supported: true, mimeType: 'video/webm' });
  });

  it('records, ticks, supports early stop with download, and suppresses download on cancel', () => {
    vi.useFakeTimers();

    const stoppedTracks: number[] = [];
    const mockStream = {
      getTracks: () => [
        { stop: () => stoppedTracks.push(1) },
        { stop: () => stoppedTracks.push(2) },
      ],
    };

    const mockCanvas = {
      captureStream: vi.fn(() => mockStream),
    } as unknown as HTMLCanvasElement;

    const anchorClicks: Array<{ download: string; href: string }> = [];
    const g = globalThis as Record<string, unknown>;
    const prevDoc = g.document;
    const prevMR = g.MediaRecorder;
    const prevUrl = g.URL;

    let lastRecorder: {
      state: string;
      ondataavailable: ((e: { data: Blob }) => void) | null;
      onstop: (() => void) | null;
      onerror: ((e: unknown) => void) | null;
      start: () => void;
      stop: () => void;
    } | null = null;

    class MockMediaRecorder {
      static isTypeSupported = (m: string) => m === 'video/webm;codecs=vp9';
      state = 'inactive';
      mimeType = 'video/webm;codecs=vp9';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor() {
        lastRecorder = this;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        if (this.state === 'inactive') return;
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['webm-bytes'], { type: this.mimeType }) });
        this.onstop?.();
      }
    }

    g.MediaRecorder = MockMediaRecorder;
    g.URL = {
      createObjectURL: () => 'blob:mock-webm',
      revokeObjectURL: () => {},
    };
    g.document = {
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
      createElement: () => {
        const a = {
          href: '',
          download: '',
          style: {},
          click() {
            anchorClicks.push({ download: this.download, href: this.href });
          },
        };
        return a;
      },
    };

    try {
      const ticks: number[] = [];
      const doneCalls: Array<{ filename: string; stoppedEarly: boolean; blobSize: number }> = [];

      const session = recordCanvasToWebM({
        canvas: mockCanvas,
        filename: 'demo-clip',
        durationMs: 4000,
        fps: 30,
        onTick: (rem) => ticks.push(rem),
        onComplete: (info) => doneCalls.push(info),
      });

      expect(session.isRecording()).toBe(true);
      expect(mockCanvas.captureStream).toHaveBeenCalledWith(30);
      vi.advanceTimersByTime(600);
      expect(ticks.length).toBeGreaterThanOrEqual(2);

      // Early stop triggers download
      session.stop();
      expect(session.isRecording()).toBe(false);
      expect(lastRecorder).not.toBeNull();
      expect(doneCalls).toHaveLength(1);
      expect(doneCalls[0].stoppedEarly).toBe(true);
      expect(doneCalls[0].filename).toBe('demo-clip.webm');
      expect(anchorClicks).toEqual([{ download: 'demo-clip.webm', href: 'blob:mock-webm' }]);
      expect(stoppedTracks).toEqual([1, 2]);

      // Cancel suppresses download
      const cancelComplete = vi.fn();
      const s2 = recordCanvasToWebM({
        canvas: mockCanvas,
        filename: 'cancelled.webm',
        durationMs: 4000,
        onComplete: cancelComplete,
      });
      s2.cancel();
      expect(s2.isRecording()).toBe(false);
      expect(cancelComplete).not.toHaveBeenCalled();
      expect(anchorClicks).toHaveLength(1);
    } finally {
      g.document = prevDoc;
      g.MediaRecorder = prevMR;
      g.URL = prevUrl;
    }
  });
});
