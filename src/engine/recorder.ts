export const PREFERRED_WEBM_MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

export interface WebMRecorderCapabilities {
  supported: boolean;
  mimeType: string | null;
  reason?: string;
}

export interface RecorderEnv {
  canvas?: { captureStream?: unknown } | null;
  MediaRecorder?: {
    new (stream: MediaStream, opts?: MediaRecorderOptions): MediaRecorder;
    isTypeSupported?: (mime: string) => boolean;
  } | null;
}

export function detectWebMRecordingSupport(
  env?: RecorderEnv
): WebMRecorderCapabilities {
  const mr =
    env && 'MediaRecorder' in env
      ? env.MediaRecorder ?? null
      : typeof MediaRecorder !== 'undefined'
        ? MediaRecorder
        : null;

  if (!mr) {
    return {
      supported: false,
      mimeType: null,
      reason: 'media-recorder-unavailable',
    };
  }

  const hasCapture =
    env && 'canvas' in env
      ? Boolean(env.canvas && typeof env.canvas.captureStream === 'function')
      : typeof HTMLCanvasElement !== 'undefined' &&
        typeof HTMLCanvasElement.prototype?.captureStream === 'function';

  if (!hasCapture) {
    return {
      supported: false,
      mimeType: null,
      reason: 'capture-stream-unavailable',
    };
  }

  if (typeof mr.isTypeSupported === 'function') {
    for (const mime of PREFERRED_WEBM_MIME_TYPES) {
      try {
        if (mr.isTypeSupported(mime)) {
          return { supported: true, mimeType: mime };
        }
      } catch {
        // Ignore probe failures for individual codecs
      }
    }
    return {
      supported: false,
      mimeType: null,
      reason: 'no-webm-codec',
    };
  }

  return { supported: true, mimeType: 'video/webm' };
}

export interface CanvasRecordingSession {
  stop(): void;
  cancel(): void;
  isRecording(): boolean;
}

export interface RecordCanvasOptions {
  canvas: HTMLCanvasElement;
  filename?: string;
  durationMs?: number;
  fps?: number;
  onTick?: (remainingMs: number, elapsedMs: number) => void;
  onComplete?: (info: {
    filename: string;
    blobSize: number;
    stoppedEarly: boolean;
    mimeType: string;
  }) => void;
  onError?: (err: Error) => void;
}

function normalizeWebMFilename(name?: string): string {
  const trimmed = (name ?? '').trim();
  const base = trimmed || 'linear-algebra-clip.webm';
  return base.toLowerCase().endsWith('.webm') ? base : `${base}.webm`;
}

function toError(err: unknown): Error {
  if (err instanceof Error) return err;
  if (typeof err === 'string') return new Error(err);
  return new Error('WebM recording error');
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream || typeof stream.getTracks !== 'function') return;
  try {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    }
  } catch {
    // Ignore getTracks errors
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  if (
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  let url: string | null = null;
  try {
    url = URL.createObjectURL(blob);
    if (
      typeof document !== 'undefined' &&
      typeof document.createElement === 'function'
    ) {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      if (a.style) {
        a.style.display = 'none';
      }
      if (document.body && typeof document.body.appendChild === 'function') {
        document.body.appendChild(a);
      }
      if (typeof a.click === 'function') {
        a.click();
      }
      if (typeof a.remove === 'function') {
        a.remove();
      } else if (a.parentNode && typeof a.parentNode.removeChild === 'function') {
        a.parentNode.removeChild(a);
      }
    }
  } catch {
    // Swallow download errors in headless/restricted environments
  } finally {
    if (url && typeof URL.revokeObjectURL === 'function') {
      const toRevoke = url;
      setTimeout(() => {
        try {
          URL.revokeObjectURL(toRevoke);
        } catch {
          // Ignore revoke errors
        }
      }, 1000);
    }
  }
}

export function recordCanvasToWebM(
  opts: RecordCanvasOptions
): CanvasRecordingSession {
  const filename = normalizeWebMFilename(opts.filename);
  const durationMs =
    typeof opts.durationMs === 'number' && opts.durationMs > 0
      ? opts.durationMs
      : 4000;
  const fps =
    typeof opts.fps === 'number' && opts.fps > 0 ? opts.fps : 30;

  const caps = detectWebMRecordingSupport({ canvas: opts.canvas });
  if (!caps.supported || !caps.mimeType) {
    opts.onError?.(
      new Error(`WebM recording unsupported: ${caps.reason ?? 'unknown'}`)
    );
    return {
      stop() {},
      cancel() {},
      isRecording: () => false,
    };
  }

  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let autoStopTimer: ReturnType<typeof setTimeout> | null = null;

  let recording = true;
  let finished = false;
  let cancelled = false;
  let stopRequested = false;
  let stoppedEarly = false;

  const chunks: Blob[] = [];
  const chosenMime = caps.mimeType;

  const clearTimers = (): void => {
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (autoStopTimer !== null) {
      clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
  };

  const fail = (err: unknown): void => {
    if (finished) return;
    finished = true;
    recording = false;
    clearTimers();
    stopStreamTracks(stream);
    opts.onError?.(toError(err));
  };

  const handleStop = (): void => {
    if (finished) return;
    finished = true;
    recording = false;
    clearTimers();
    stopStreamTracks(stream);
    if (cancelled) return;

    const actualMime =
      (recorder && typeof recorder.mimeType === 'string' && recorder.mimeType) ||
      chosenMime;
    const blob = new Blob(chunks, { type: actualMime });
    triggerDownload(blob, filename);
    opts.onComplete?.({
      filename,
      blobSize: blob.size,
      stoppedEarly,
      mimeType: actualMime,
    });
  };

  const requestRecorderStop = (early: boolean): void => {
    if (finished || stopRequested || cancelled) return;
    stopRequested = true;
    stoppedEarly = early;
    recording = false;
    clearTimers();

    if (!recorder) {
      handleStop();
      return;
    }
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        handleStop();
      }
    } catch (err) {
      fail(err);
    }
  };

  try {
    stream = opts.canvas.captureStream(fps);
    const recorderOpts: MediaRecorderOptions = { mimeType: chosenMime };
    recorder = new MediaRecorder(stream, recorderOpts);

    const onData = (ev: Event): void => {
      const dataEv = ev as BlobEvent;
      if (dataEv.data && dataEv.data.size > 0) {
        chunks.push(dataEv.data);
      }
    };

    const onErr = (ev: Event): void => {
      const errEv = ev as Event & { error?: unknown };
      fail(errEv.error ?? new Error('MediaRecorder error'));
    };

    if (typeof recorder.addEventListener === 'function') {
      recorder.addEventListener('dataavailable', onData);
      recorder.addEventListener('stop', handleStop);
      recorder.addEventListener('error', onErr);
    } else {
      recorder.ondataavailable = onData;
      recorder.onstop = handleStop;
      recorder.onerror = onErr;
    }

    const startTime = Date.now();
    recorder.start();

    tickTimer = setInterval(() => {
      if (finished || stopRequested || cancelled) return;
      const elapsed = Math.min(durationMs, Math.max(0, Date.now() - startTime));
      const remaining = Math.max(0, durationMs - elapsed);
      opts.onTick?.(remaining, elapsed);
    }, 200);

    autoStopTimer = setTimeout(() => {
      requestRecorderStop(false);
    }, durationMs);
  } catch (err) {
    fail(err);
  }

  return {
    stop() {
      requestRecorderStop(true);
    },
    cancel() {
      if (finished || cancelled) return;
      cancelled = true;
      stopRequested = true;
      recording = false;
      clearTimers();
      try {
        if (recorder && recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          finished = true;
        }
      } catch {
        finished = true;
      } finally {
        stopStreamTracks(stream);
      }
    },
    isRecording() {
      return recording;
    },
  };
}
