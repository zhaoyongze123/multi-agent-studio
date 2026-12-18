import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatDateTime,
  formatDurationMs,
  formatFileSize,
  formatFullTimestamp,
  formatMessageTime,
} from './format-time.js';

describe('format-time utilities', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('formats durations cleanly across ms, s, and m', () => {
    expect(formatDurationMs(420)).toBe('420ms');
    expect(formatDurationMs(2340)).toBe('2.3s');
    expect(formatDurationMs(12_000)).toBe('12s');
    expect(formatDurationMs(65_000)).toBe('1m 5s');
    expect(formatDurationMs(undefined)).toBe('');
  });

  it('formats file sizes cleanly', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.00 MB');
  });

  it('handles valid and invalid timestamps safely', () => {
    expect(formatMessageTime('invalid')).toBe('');
    expect(formatFullTimestamp('invalid')).toBe('');
    expect(formatDateTime('invalid')).toBe('');
    const iso = new Date().toISOString();
    expect(formatMessageTime(iso).length).toBeGreaterThan(0);
    expect(formatFullTimestamp(iso).length).toBeGreaterThan(0);
    expect(formatDateTime(iso).length).toBeGreaterThan(0);
  });

  it('formats and compares day boundaries in Asia/Shanghai regardless of host timezone', () => {
    vi.useFakeTimers();
    // 2026-12-19 00:30 Asia/Shanghai == 2026-12-18 16:30 UTC
    vi.setSystemTime(new Date('2026-12-18T16:30:00Z'));
    const sameShanghaiDay = '2026-12-18T16:10:00Z'; // 12-19 00:10 上海
    const previousShanghaiDay = '2026-12-18T15:30:00Z'; // 12-18 23:30 上海
    const forZones: Array<{ tz: string; expected: string[] }> = [
      { tz: 'UTC', expected: ['00:10', '12/18 23:30'] },
      { tz: 'America/Los_Angeles', expected: ['00:10', '12/18 23:30'] },
      { tz: 'Asia/Shanghai', expected: ['00:10', '12/18 23:30'] },
    ];
    const originalTz = process.env.TZ;
    try {
      for (const { tz, expected } of forZones) {
        process.env.TZ = tz;
        expect(formatMessageTime(sameShanghaiDay), tz).toBe(expected[0]);
        expect(formatMessageTime(previousShanghaiDay), tz).toBe(expected[1]);
        expect(formatFullTimestamp('2026-12-18T16:30:05Z'), tz).toBe('2026/12/19 00:30:05');
        expect(formatDateTime('2026-12-18T16:30:05Z'), tz).toBe('2026/12/19 00:30');
      }
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });
});
