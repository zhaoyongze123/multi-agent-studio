import { describe, expect, it } from 'vitest';
import {
  classifyViewportWidth,
  computeKeyboardInsetPx,
} from './useViewportMode.ts';

describe('useViewportMode pure responsive helpers', () => {
  it('classifies all 6 acceptance matrix viewports accurately', () => {
    expect(classifyViewportWidth(360)).toBe('mobile');
    expect(classifyViewportWidth(390)).toBe('mobile');
    expect(classifyViewportWidth(430)).toBe('mobile');
    expect(classifyViewportWidth(767)).toBe('mobile');
    expect(classifyViewportWidth(768)).toBe('tablet');
    expect(classifyViewportWidth(1023)).toBe('tablet');
    expect(classifyViewportWidth(1024)).toBe('desktop');
    expect(classifyViewportWidth(1440)).toBe('desktop');
  });

  it('ignores small browser chrome deltas and reports soft keyboard height accurately', () => {
    expect(computeKeyboardInsetPx(844, 844, 0)).toBe(0);
    expect(computeKeyboardInsetPx(844, 790, 0)).toBe(0);
    expect(computeKeyboardInsetPx(844, 520, 0)).toBe(324);
    expect(computeKeyboardInsetPx(844, 520, 20)).toBe(304);
    expect(computeKeyboardInsetPx(Number.NaN, 500, 0)).toBe(0);
  });
});
