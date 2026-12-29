import type { ChapterModule } from './types';

export const PROGRESS_STORAGE_KEY = 'la-lab-progress';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface ChapterProgressSummary {
  chapterId: string;
  completed: number;
  total: number;
  allDone: boolean;
  completedIds: string[];
}

export interface ProgressStore {
  getCompleted(chapterId: string): ReadonlySet<string>;
  isCompleted(chapterId: string, challengeId: string): boolean;
  markCompleted(chapterId: string, challengeId: string): boolean;
  getChapterProgress(chapterId: string): ChapterProgressSummary;
  getAllChapterProgress(): ChapterProgressSummary[];
  getTotalProgress(): { completed: number; total: number };
  resetAll(): void;
  reload(): void;
}

interface StoredProgressV1 {
  v: 1;
  completed: Record<string, string[]>;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage === null) return null;
  if (storage !== undefined) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore SecurityError or unavailable storage
  }
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createProgressStore(
  chapters: readonly ChapterModule[],
  storage?: StorageLike | null
): ProgressStore {
  const backing = resolveStorage(storage);

  const validChallengesByChapter = new Map<string, Set<string>>();
  for (const ch of chapters) {
    const ids = new Set<string>();
    for (const challenge of ch.challenges) {
      ids.add(challenge.id);
    }
    validChallengesByChapter.set(ch.id, ids);
  }

  let completedMap = new Map<string, Set<string>>();

  const parseAndLoad = (raw: string | null): Map<string, Set<string>> => {
    const next = new Map<string, Set<string>>();
    if (!raw) return next;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return next;
    }

    if (!isPlainObject(parsed) || parsed.v !== 1 || !isPlainObject(parsed.completed)) {
      return next;
    }

    for (const [chapterId, rawIds] of Object.entries(parsed.completed)) {
      const validIds = validChallengesByChapter.get(chapterId);
      if (!validIds || !Array.isArray(rawIds)) continue;

      const accepted = new Set<string>();
      for (const item of rawIds) {
        if (typeof item === 'string' && validIds.has(item)) {
          accepted.add(item);
        }
      }
      if (accepted.size > 0) {
        next.set(chapterId, accepted);
      }
    }

    return next;
  };

  const persist = (): void => {
    if (!backing) return;
    const completed: Record<string, string[]> = {};
    for (const [chapterId, ids] of completedMap) {
      if (ids.size > 0) {
        completed[chapterId] = [...ids].sort();
      }
    }
    const payload: StoredProgressV1 = { v: 1, completed };
    try {
      backing.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota or restricted storage errors
    }
  };

  const loadFromStorage = (): void => {
    if (!backing) return;
    let raw: string | null;
    try {
      raw = backing.getItem(PROGRESS_STORAGE_KEY);
    } catch {
      return;
    }
    completedMap = parseAndLoad(raw);
  };

  loadFromStorage();

  const getCompleted = (chapterId: string): ReadonlySet<string> => {
    const existing = completedMap.get(chapterId);
    return existing ? new Set(existing) : new Set();
  };

  const isCompleted = (chapterId: string, challengeId: string): boolean => {
    return completedMap.get(chapterId)?.has(challengeId) ?? false;
  };

  const markCompleted = (chapterId: string, challengeId: string): boolean => {
    const validIds = validChallengesByChapter.get(chapterId);
    if (!validIds || !validIds.has(challengeId)) {
      return false;
    }
    let set = completedMap.get(chapterId);
    if (!set) {
      set = new Set<string>();
      completedMap.set(chapterId, set);
    }
    if (set.has(challengeId)) {
      return false;
    }
    set.add(challengeId);
    persist();
    return true;
  };

  const getChapterProgress = (chapterId: string): ChapterProgressSummary => {
    const validIds = validChallengesByChapter.get(chapterId);
    if (!validIds) {
      return {
        chapterId,
        completed: 0,
        total: 0,
        allDone: false,
        completedIds: [],
      };
    }
    const completedIds = [...(completedMap.get(chapterId) ?? [])].sort();
    const completed = completedIds.length;
    const total = validIds.size;
    return {
      chapterId,
      completed,
      total,
      allDone: total > 0 && completed >= total,
      completedIds,
    };
  };

  const getAllChapterProgress = (): ChapterProgressSummary[] => {
    return chapters.map((ch) => getChapterProgress(ch.id));
  };

  const getTotalProgress = (): { completed: number; total: number } => {
    let completed = 0;
    let total = 0;
    for (const ch of chapters) {
      total += ch.challenges.length;
      completed += completedMap.get(ch.id)?.size ?? 0;
    }
    return { completed, total };
  };

  const resetAll = (): void => {
    completedMap.clear();
    if (!backing) return;
    try {
      backing.removeItem(PROGRESS_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  };

  const reload = (): void => {
    loadFromStorage();
  };

  return {
    getCompleted,
    isCompleted,
    markCompleted,
    getChapterProgress,
    getAllChapterProgress,
    getTotalProgress,
    resetAll,
    reload,
  };
}
