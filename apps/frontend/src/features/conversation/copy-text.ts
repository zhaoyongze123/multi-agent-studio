import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import {
  buildBusinessPresentation,
  formatBusinessPresentationAsMarkdown,
} from './business-presentation';

/**
 * 提取用户实际可见的完整业务结果文本，与 BusinessResultCard 共享同一呈现模型（避免只复制摘要或复制占位语句）。
 */
export function extractBusinessCopyText(
  output: Record<string, unknown> | null | undefined,
  snapshot: RunSnapshot | null | undefined,
  fallbackContent?: string,
  dsl?: WorkflowDSL | null,
): string {
  const resolved = output ?? snapshot?.output ?? null;
  if (resolved && typeof resolved === 'object' && Object.keys(resolved).length > 0) {
    const presentation = buildBusinessPresentation(resolved, dsl, snapshot?.artifacts ?? []);
    const markdown = formatBusinessPresentationAsMarkdown(presentation);
    if (markdown) {
      return markdown;
    }
    return JSON.stringify(resolved, null, 2);
  }

  const latestInvocation = Object.values(snapshot?.invocations ?? {})
    .filter((inv) => inv.status === 'succeeded')
    .sort((a, b) => a.firstSeq - b.firstSeq)
    .at(-1);
  if (latestInvocation) {
    const markdown = formatBusinessPresentationAsMarkdown(
      buildBusinessPresentation(latestInvocation.output ?? null, dsl, snapshot?.artifacts ?? []),
    );
    if (markdown) return markdown;
    const text = latestInvocation.parts
      .flatMap((p) => (p.kind === 'text' ? [p.text] : []))
      .join('');
    if (text.trim()) return text.trim();
  }

  if (snapshot?.nodes) {
    const nodeEntries = Object.values(snapshot.nodes)
      .filter((n) => n.attempts.length > 0)
      .sort((a, b) => {
        const aTime =
          a.attempts[a.attempts.length - 1]?.finishedAt ??
          a.attempts[a.attempts.length - 1]?.startedAt ??
          '';
        const bTime =
          b.attempts[b.attempts.length - 1]?.finishedAt ??
          b.attempts[b.attempts.length - 1]?.startedAt ??
          '';
        return aTime.localeCompare(bTime);
      });
    const lastNode = nodeEntries[nodeEntries.length - 1];
    const latest = lastNode?.attempts[lastNode.attempts.length - 1];
    if (latest) {
      if (latest.output && Object.keys(latest.output).length > 0) {
        const markdown = formatBusinessPresentationAsMarkdown(
          buildBusinessPresentation(latest.output, dsl, snapshot.artifacts ?? []),
        );
        if (markdown) return markdown;
      }
      if (latest.streamingText.trim()) {
        return latest.streamingText.trim();
      }
    }
  }

  if (snapshot?.error) {
    return snapshot.error;
  }

  return fallbackContent || '';
}
