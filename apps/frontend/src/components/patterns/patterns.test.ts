import { describe, expect, it } from 'vitest';
import { formatElapsedParts } from './elapsed.js';

describe('interaction patterns helpers', () => {
  it('returns empty elapsed parts for null, undefined, negative, or non-finite durations', () => {
    expect(formatElapsedParts(null).hasValue).toBe(false);
    expect(formatElapsedParts(undefined).hasValue).toBe(false);
    expect(formatElapsedParts(-10).hasValue).toBe(false);
    expect(formatElapsedParts(Number.NaN).hasValue).toBe(false);
  });

  it('formats sub-second and multi-minute durations accurately', () => {
    expect(formatElapsedParts(450)).toEqual({
      hasValue: true,
      ms: 450,
      totalSeconds: 0,
      minutes: 0,
      seconds: 0,
    });

    expect(formatElapsedParts(125_400)).toEqual({
      hasValue: true,
      ms: 125_400,
      totalSeconds: 125,
      minutes: 2,
      seconds: 5,
    });
  });
});
