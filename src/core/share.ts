import type { ChapterShareState, Mat, Vec2, VecN } from './types';

const MAX_ENCODED_LEN = 8192;

function compactValue(v: unknown, depth = 0): unknown {
  if (depth > 4) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return 0;
    const rounded = Math.round(v * 10000) / 10000;
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  if (typeof v === 'boolean' || typeof v === 'string' || v === null) {
    return v;
  }
  if (Array.isArray(v)) {
    return v.map((item) => compactValue(item, depth + 1));
  }
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val !== undefined) {
        out[k] = compactValue(val, depth + 1);
      }
    }
    return out;
  }
  return undefined;
}

const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  let b64: string;
  if (typeof btoa === 'function') {
    b64 = btoa(binary);
  } else {
    b64 = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i];
      const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
      const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
      const triplet = (a << 16) | (b << 8) | c;
      b64 += B64_CHARS[(triplet >> 18) & 63];
      b64 += B64_CHARS[(triplet >> 12) & 63];
      b64 += i + 1 < bytes.length ? B64_CHARS[(triplet >> 6) & 63] : '=';
      b64 += i + 2 < bytes.length ? B64_CHARS[triplet & 63] : '=';
    }
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    return null;
  }
  const paddedLen = input.length + ((4 - (input.length % 4)) % 4);
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(paddedLen, '=');
  try {
    if (typeof atob === 'function') {
      const binary = atob(b64);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    const out: number[] = [];
    for (let i = 0; i < b64.length; i += 4) {
      const c1 = B64_CHARS.indexOf(b64[i]);
      const c2 = B64_CHARS.indexOf(b64[i + 1]);
      const c3 = b64[i + 2] === '=' ? -1 : B64_CHARS.indexOf(b64[i + 2]);
      const c4 = b64[i + 3] === '=' ? -1 : B64_CHARS.indexOf(b64[i + 3]);
      if (c1 < 0 || c2 < 0 || (b64[i + 2] !== '=' && c3 < 0) || (b64[i + 3] !== '=' && c4 < 0)) {
        return null;
      }
      const triplet = (c1 << 18) | (c2 << 12) | ((c3 < 0 ? 0 : c3) << 6) | (c4 < 0 ? 0 : c4);
      out.push((triplet >> 16) & 255);
      if (c3 >= 0) out.push((triplet >> 8) & 255);
      if (c4 >= 0) out.push(triplet & 255);
    }
    return new Uint8Array(out);
  } catch {
    return null;
  }
}

export function encodeShareState(state: ChapterShareState): string {
  const compacted = compactValue(state);
  const json = JSON.stringify(compacted);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodeShareState(encoded: string): ChapterShareState | null {
  if (typeof encoded !== 'string') return null;
  const trimmed = encoded.trim();
  if (!trimmed || trimmed.length > MAX_ENCODED_LEN) return null;
  const bytes = base64UrlToBytes(trimmed);
  if (!bytes) return null;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed as ChapterShareState;
  } catch {
    return null;
  }
}

export function parseLocationHash(
  hash: string,
  validChapterIds: readonly string[]
): { chapterId: string | null; state: ChapterShareState | null } {
  const raw = hash.replace(/^#/, '').trim();
  if (!raw) {
    return { chapterId: null, state: null };
  }

  // Supports both "#ch2?s=<payload>" and "#ch2&s=<payload>"
  const sepIdx = raw.search(/[?&]/);
  const idPart = (sepIdx >= 0 ? raw.slice(0, sepIdx) : raw).trim();
  const paramPart = sepIdx >= 0 ? raw.slice(sepIdx + 1) : '';

  const chapterId = validChapterIds.includes(idPart) ? idPart : null;
  let state: ChapterShareState | null = null;
  if (paramPart) {
    const params = new URLSearchParams(paramPart);
    const s = params.get('s');
    if (s) {
      state = decodeShareState(s);
    }
  }
  return { chapterId, state };
}

export function parseShareFromLocation(
  search: string,
  hash: string,
  validChapterIds: readonly string[]
): { chapterId: string | null; state: ChapterShareState | null } {
  const fromHash = parseLocationHash(hash, validChapterIds);
  if (fromHash.state) {
    return fromHash;
  }
  if (search) {
    const clean = search.startsWith('?') ? search.slice(1) : search;
    const params = new URLSearchParams(clean);
    const chParam = params.get('ch');
    const sParam = params.get('s');
    const chapterId =
      fromHash.chapterId ??
      (chParam && validChapterIds.includes(chParam) ? chParam : null);
    const state = sParam ? decodeShareState(sParam) : null;
    return { chapterId, state };
  }
  return fromHash;
}

export function buildShareHash(
  chapterId: string,
  state: ChapterShareState | null | undefined
): string {
  if (!state || Object.keys(state).length === 0) {
    return `#${chapterId}`;
  }
  const encoded = encodeShareState(state);
  return `#${chapterId}?s=${encoded}`;
}

export function buildShareUrl(
  href: string,
  chapterId: string,
  state: ChapterShareState | null | undefined
): string {
  const hashIdx = href.indexOf('#');
  const base = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  return `${base}${buildShareHash(chapterId, state)}`;
}

// --- Safe Value Validators for Chapter applyShareState ---

export function asFiniteNumber(
  v: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, v));
}

export function asInt(
  v: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function asBoolean(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function asEnum<T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

export function asNumberVector(
  v: unknown,
  expectedLen: number,
  fallback: VecN,
  min: number,
  max: number
): VecN {
  if (!Array.isArray(v) || v.length !== expectedLen) {
    return [...fallback];
  }
  const out: VecN = [];
  for (let i = 0; i < expectedLen; i++) {
    const item = v[i];
    if (typeof item !== 'number' || !Number.isFinite(item)) {
      return [...fallback];
    }
    out.push(Math.max(min, Math.min(max, item)));
  }
  return out;
}

export function asMatrix(
  v: unknown,
  rows: number,
  cols: number,
  fallback: Mat,
  min: number,
  max: number
): Mat {
  if (!Array.isArray(v) || v.length !== rows) {
    return fallback.map((r) => [...r]);
  }
  const out: Mat = [];
  for (let r = 0; r < rows; r++) {
    const row = v[r];
    if (!Array.isArray(row) || row.length !== cols) {
      return fallback.map((rr) => [...rr]);
    }
    const nextRow: number[] = [];
    for (let c = 0; c < cols; c++) {
      const cell = row[c];
      if (typeof cell !== 'number' || !Number.isFinite(cell)) {
        return fallback.map((rr) => [...rr]);
      }
      nextRow.push(Math.max(min, Math.min(max, cell)));
    }
    out.push(nextRow);
  }
  return out;
}

export function asPointList2D(
  v: unknown,
  minPts: number,
  maxPts: number,
  fallback: Vec2[],
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): Vec2[] {
  if (!Array.isArray(v) || v.length < minPts || v.length > maxPts) {
    return fallback.map((p) => [p[0], p[1]]);
  }
  const out: Vec2[] = [];
  for (const item of v) {
    if (
      !Array.isArray(item) ||
      item.length !== 2 ||
      typeof item[0] !== 'number' ||
      !Number.isFinite(item[0]) ||
      typeof item[1] !== 'number' ||
      !Number.isFinite(item[1])
    ) {
      return fallback.map((p) => [p[0], p[1]]);
    }
    out.push([
      Math.max(minX, Math.min(maxX, item[0])),
      Math.max(minY, Math.min(maxY, item[1])),
    ]);
  }
  return out;
}
