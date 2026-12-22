import type { RunUsageSummary } from '@studio/contracts';

/** 运行 Token/额度摘要徽标：实时监控与历史回放工具栏共用 */
export function RunUsageBadge({ usage }: { usage: RunUsageSummary | undefined }) {
  if (!usage || usage.invocationsWithUsage <= 0) return null;

  return (
    <span
      data-testid="run-usage-badge"
      title={`输入 ${usage.inputTokens.toLocaleString()} / 输出 ${usage.outputTokens.toLocaleString()}`}
      className="rounded border border-[var(--border)] bg-[var(--muted)]/40 px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)]"
    >
      Tokens: {usage.totalTokens.toLocaleString()}
      {usage.credits > 0 ? ` · ${usage.credits} credits` : ''}
    </span>
  );
}
