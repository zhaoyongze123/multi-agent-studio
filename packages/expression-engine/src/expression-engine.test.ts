import { describe, expect, it } from 'vitest';
import {
  analyzeFeelExpression,
  evaluateFeelBoolean,
  MAX_FEEL_EXPRESSION_LENGTH,
} from './index.js';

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

  it('extracts referenced FEEL variable paths for static validation', () => {
    const gate = analyzeFeelExpression(
      'nd_risk.output.riskLevel = "high" and state.reworkCount < 2',
    );
    expect(gate.ok).toBe(true);
    expect(gate.references.map((r) => r.path.join('.'))).toEqual([
      'nd_risk.output.riskLevel',
      'state.reworkCount',
    ]);

    const shorthand = analyzeFeelExpression('passed = true');
    expect(shorthand.ok).toBe(true);
    expect(shorthand.references.map((r) => r.root)).toEqual(['passed']);
  });

  it('reports malformed FEEL expressions', () => {
    const res = analyzeFeelExpression('nd_risk.output.riskLevel =');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });
});
