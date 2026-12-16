import { describe, expect, it } from 'vitest';
import { evaluateFeelBoolean, MAX_FEEL_EXPRESSION_LENGTH } from './index.js';

describe('expression-engine', () => {
  it('evaluates FEEL boolean condition accurately', () => {
    const res = evaluateFeelBoolean(
      'nd_biz.output.passed = true and nd_test.output.passed = true',
      {
        nd_biz: { output: { passed: true } },
        nd_test: { output: { passed: false } },
      },
    );
    expect(res.ok).toBe(true);
    expect(res.matched).toBe(false);
  });

  it('rejects oversized FEEL expressions', () => {
    const longExpr = 'a = 1 ' + 'and a = 1 '.repeat(200);
    expect(longExpr.length).toBeGreaterThan(MAX_FEEL_EXPRESSION_LENGTH);
    const res = evaluateFeelBoolean(longExpr, { a: 1 });
    expect(res.ok).toBe(false);
  });
});
