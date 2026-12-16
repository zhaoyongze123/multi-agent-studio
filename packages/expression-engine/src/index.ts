import { evaluate } from '@bpmn-io/feelin';

export const MAX_FEEL_EXPRESSION_LENGTH = 1024;

export interface FeelEvalResult {
  ok: boolean;
  value?: unknown;
  error?: string;
}

export function evaluateFeelCondition(
  expression: string,
  context: Record<string, unknown>,
): FeelEvalResult {
  if (!expression || expression.trim().length === 0) {
    return { ok: false, error: 'FEEL 表达式不能为空' };
  }
  if (expression.length > MAX_FEEL_EXPRESSION_LENGTH) {
    return {
      ok: false,
      error: `FEEL 表达式长度超过限制 (${MAX_FEEL_EXPRESSION_LENGTH})`,
    };
  }
  try {
    const raw = evaluate(expression, context) as unknown;
    const value =
      raw && typeof raw === 'object' && 'value' in raw
        ? (raw as { value: unknown }).value
        : raw;
    return { ok: true, value };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'FEEL 求值失败',
    };
  }
}

export function evaluateFeelBoolean(
  expression: string,
  context: Record<string, unknown>,
): { ok: boolean; matched: boolean; error?: string } {
  const res = evaluateFeelCondition(expression, context);
  if (!res.ok) {
    return { ok: false, matched: false, error: res.error };
  }
  return { ok: true, matched: res.value === true };
}
