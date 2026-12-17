import type { RunSnapshot } from '@studio/contracts';

/**
 * 提取用户实际可见的业务结果文本，供 ActionBar 复制按钮使用（避免复制初始占位消息）。
 */
export function extractBusinessCopyText(
  output: Record<string, unknown> | null | undefined,
  snapshot: RunSnapshot | null | undefined,
  fallbackContent?: string,
): string {
  const resolved = output ?? snapshot?.output ?? null;
  if (resolved && typeof resolved === 'object') {
    for (const key of ['summary', 'content', 'headline', 'conclusion', 'message', 'report']) {
      const val = resolved[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
    const nestedTexts: string[] = [];
    for (const val of Object.values(resolved)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const rec = val as Record<string, unknown>;
        for (const key of ['summary', 'content', 'headline', 'conclusion']) {
          if (typeof rec[key] === 'string' && (rec[key] as string).trim()) {
            nestedTexts.push((rec[key] as string).trim());
            break;
          }
        }
      }
    }
    if (nestedTexts.length > 0) {
      return nestedTexts.join('\n\n');
    }
    if (Object.keys(resolved).length > 0) {
      return JSON.stringify(resolved, null, 2);
    }
  }

  if (snapshot?.nodes) {
    const nodeSummaries: string[] = [];
    for (const node of Object.values(snapshot.nodes)) {
      const latest = node.attempts[node.attempts.length - 1];
      if (!latest) continue;
      const out = latest.output;
      if (out && typeof out.summary === 'string' && out.summary.trim()) {
        nodeSummaries.push(out.summary.trim());
      } else if (latest.streamingText.trim()) {
        nodeSummaries.push(latest.streamingText.trim());
      }
    }
    if (nodeSummaries.length > 0) {
      return nodeSummaries[nodeSummaries.length - 1]!;
    }
  }

  if (snapshot?.error) {
    return snapshot.error;
  }

  return fallbackContent || '';
}
