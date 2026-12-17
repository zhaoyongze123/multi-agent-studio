import { describe, expect, it } from 'vitest';
import {
  formatDurationMs,
  formatFileSize,
  formatFullTimestamp,
  formatMessageTime,
} from './format-time.js';

describe('format-time utilities', () => {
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
    const iso = new Date().toISOString();
    expect(formatMessageTime(iso).length).toBeGreaterThan(0);
    expect(formatFullTimestamp(iso).length).toBeGreaterThan(0);
  });
});
