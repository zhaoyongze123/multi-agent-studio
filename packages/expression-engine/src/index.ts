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
      raw && typeof raw === 'object' && 'value' in raw ? (raw as { value: unknown }).value : raw;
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

export interface FeelVariableReference {
  root: string;
  path: string[];
}

export interface FeelExpressionAnalysis {
  ok: boolean;
  error?: string;
  references: FeelVariableReference[];
}

function extractReferencePath(expression: string, from: number, fallbackName: string): string[] {
  if (from < 0) return [fallbackName];
  const matched = expression
    .slice(from)
    .match(/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/);
  if (!matched) return [fallbackName];
  const segments = matched[0].split('.');
  if (segments[0] !== fallbackName) return [fallbackName];
  return segments;
}

/**
 * 静态分析 FEEL 条件表达式：
 * - 校验语法与长度限制
 * - 提取引用的变量路径，用于发布前变量引用检查（解释器上下文为 start/state/<nodeId>.output）
 */
export function analyzeFeelExpression(expression: string): FeelExpressionAnalysis {
  if (!expression || expression.trim().length === 0) {
    return { ok: false, error: 'FEEL 表达式不能为空', references: [] };
  }
  if (expression.length > MAX_FEEL_EXPRESSION_LENGTH) {
    return {
      ok: false,
      error: `FEEL 表达式长度超过限制 (${MAX_FEEL_EXPRESSION_LENGTH})`,
      references: [],
    };
  }
  try {
    const raw = evaluate(expression, {}) as
      | {
          warnings?: Array<{
            type?: string;
            message?: string;
            position?: { from?: number };
          }>;
        }
      | undefined;
    const references: FeelVariableReference[] = [];
    const seen = new Set<string>();
    for (const warning of raw?.warnings ?? []) {
      if (warning?.type !== 'NO_VARIABLE_FOUND') continue;
      const match = /^Variable '([^']+)' not found$/.exec(warning.message ?? '');
      const name = match?.[1];
      if (!name) continue;
      const path = extractReferencePath(
        expression,
        typeof warning.position?.from === 'number' ? warning.position.from : -1,
        name,
      );
      const key = path.join('.');
      if (seen.has(key)) continue;
      seen.add(key);
      references.push({ root: path[0]!, path });
    }
    return { ok: true, references };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'FEEL 表达式解析失败',
      references: [],
    };
  }
}
