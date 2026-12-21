export interface ElapsedTimeParts {
  hasValue: boolean;
  ms: number;
  totalSeconds: number;
  minutes: number;
  seconds: number;
}

/**
 * 将毫秒耗时规范化为 ProcessingStatusLine 所需的分/秒结构。
 */
export function formatElapsedParts(durationMs?: number | null): ElapsedTimeParts {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    return { hasValue: false, ms: 0, totalSeconds: 0, minutes: 0, seconds: 0 };
  }
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    hasValue: true,
    ms: Math.round(durationMs),
    totalSeconds,
    minutes,
    seconds,
  };
}
