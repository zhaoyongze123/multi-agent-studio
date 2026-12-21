import { describe, expect, it } from 'vitest';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  MOTION_STAGGER,
  MOTION_TRANSITION,
  MOTION_VARIANTS,
} from './motion.js';

describe('motion design tokens', () => {
  it('defines monotonically increasing durations aligned with CSS tokens', () => {
    expect(MOTION_DURATION.instant).toBe(0);
    expect(MOTION_DURATION.fast).toBe(0.12);
    expect(MOTION_DURATION.normal).toBe(0.2);
    expect(MOTION_DURATION.slow).toBe(0.28);
    expect(MOTION_DURATION.instant).toBeLessThan(MOTION_DURATION.fast);
    expect(MOTION_DURATION.fast).toBeLessThan(MOTION_DURATION.normal);
    expect(MOTION_DURATION.normal).toBeLessThan(MOTION_DURATION.slow);
  });

  it('defines valid cubic-bezier easing curves', () => {
    for (const curve of Object.values(MOTION_EASE)) {
      expect(curve).toHaveLength(4);
      for (const val of curve) {
        expect(Number.isFinite(val)).toBe(true);
      }
      expect(curve[0]).toBeGreaterThanOrEqual(0);
      expect(curve[0]).toBeLessThanOrEqual(1);
      expect(curve[2]).toBeGreaterThanOrEqual(0);
      expect(curve[2]).toBeLessThanOrEqual(1);
    }
  });

  it('keeps spring presets restrained for productive enterprise UI', () => {
    for (const spring of Object.values(MOTION_SPRING)) {
      expect(spring.type).toBe('spring');
      if ('bounce' in spring && typeof spring.bounce === 'number') {
        expect(spring.bounce).toBeLessThanOrEqual(0.2);
      }
    }
  });

  it('provides instant transition and bounded stagger intervals', () => {
    expect(MOTION_TRANSITION.instant.duration).toBe(0);
    expect(MOTION_STAGGER.tight).toBeLessThan(MOTION_STAGGER.normal);
    expect(MOTION_STAGGER.normal).toBeLessThan(MOTION_STAGGER.relaxed);
    expect(MOTION_VARIANTS.fadeSlideUp.initial).toEqual({ opacity: 0, y: 6 });
  });
});
