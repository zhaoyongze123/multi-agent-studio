import {
  MAX_FOLLOWUP_LABEL_CHARS,
  MAX_FOLLOWUP_PROMPT_CHARS,
  sanitizeSuggestedFollowups,
  type ContextReference,
  type ConversationCitationPartDto,
  type SuggestedFollowup,
} from '@studio/contracts';
import { citationToContextReference } from './conversation-citations.js';

export interface BuildSuggestedFollowupsInput {
  messageId: string;
  answerText: string;
  runId?: string | null;
  workflowName?: string | null;
  runInput?: Record<string, unknown> | null;
  citations?: ConversationCitationPartDto[];
}

function stripMarkdown(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 从最终回答中提取一个可引用的核心片段，避免推荐追问与本次回答脱节。 */
export function extractAnswerSnippet(answerText: string, maxChars = 36): string {
  const plain = stripMarkdown(answerText);
  if (!plain) return '';
  const sentences = plain
    .split(/[。！？!?\n；;]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  const candidate =
    sentences.find((s) => /(结论|差异|异常|建议|完成|结果|核验|发现|合计|总计)/.test(s)) ??
    sentences[0] ??
    plain;
  return candidate.length > maxChars ? `${candidate.slice(0, maxChars)}…` : candidate;
}

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

function pickBatchHint(runInput: Record<string, unknown> | null | undefined): string | null {
  if (!runInput) return null;
  for (const key of ['batchId', 'batchNo', 'batch']) {
    const value = runInput[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/**
 * 基于最终回答与真实 Run 结果生成推荐追问（最多三条）：
 * - 解释/质疑结论
 * - 查看数据依据
 * - 基于交付结果继续完善（执行类需用户确认）
 * 不调用模型、不启动工作流、不解析模型正文中的资源 ID；引用只来自服务端真实来源引用。
 */
export function buildSuggestedFollowups(input: BuildSuggestedFollowupsInput): SuggestedFollowup[] {
  const citations = input.citations ?? [];
  const snippet = extractAnswerSnippet(input.answerText);
  const runId = input.runId?.trim() || null;
  const runRef: ContextReference | null = runId
    ? {
        kind: 'run',
        sourceId: runId,
        runId,
        label: input.workflowName?.trim() || '本次执行记录',
      }
    : null;
  const artifactCitation = citations.find((c) => c.refType === 'artifact' && Boolean(c.artifactId));
  const artifactRef = artifactCitation ? citationToContextReference(artifactCitation) : null;
  const executionCitation = citations.find((c) => c.refType === 'execution');
  const executionRef = executionCitation ? citationToContextReference(executionCitation) : null;

  const raw: SuggestedFollowup[] = [];
  const mentionsAnomaly = /(异常|差异|失败|问题|风险|不一致)/.test(input.answerText);

  // 1. 对结论提出解释或质疑（涉及异常/差异时引导分析原因）
  if (snippet) {
    raw.push({
      id: `${input.messageId}_1`,
      label: mentionsAnomaly ? '分析异常原因' : '解释结论依据',
      prompt: clip(
        mentionsAnomaly
          ? `请结合「${snippet}」分析异常原因与判断依据。`
          : `请解释「${snippet}」这一结论的判断依据。`,
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'explain',
      ...(runRef || executionRef ? { references: [executionRef ?? runRef!] } : {}),
    });
  } else {
    raw.push({
      id: `${input.messageId}_1`,
      label: '继续说明要点',
      prompt: '请进一步说明本次回答的关键要点。',
      intent: 'explain',
      ...(runRef ? { references: [runRef] } : {}),
    });
  }

  // 2. 查看数据依据
  if (artifactRef && artifactCitation) {
    raw.push({
      id: `${input.messageId}_2`,
      label: '查看数据依据',
      prompt: clip(
        `请说明来源文件「${artifactCitation.label}」中的关键数据及定位范围。`,
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'explain',
      references: [artifactRef],
    });
  } else if (runRef) {
    raw.push({
      id: `${input.messageId}_2`,
      label: '查看数据依据',
      prompt: '请列出本次执行结果的数据依据与来源。',
      intent: 'explain',
      references: [runRef],
    });
  } else {
    raw.push({
      id: `${input.messageId}_2`,
      label: '举例说明',
      prompt: '请结合一个具体业务场景举例说明。',
      intent: 'explain',
    });
  }

  // 3. 分析异常原因 / 基于交付结果继续完善（执行类追问必须经用户确认）
  if (runId) {
    const batchHint = pickBatchHint(input.runInput);
    raw.push({
      id: `${input.messageId}_3`,
      label: '重新执行任务',
      prompt: clip(
        `请基于本次结果重新执行「${input.workflowName?.trim() || '业务流程'}」${batchHint ? `（批次 ${batchHint}）` : ''}。`,
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'execute',
      ...(runRef ? { references: [runRef] } : {}),
    });
  } else {
    raw.push({
      id: `${input.messageId}_3`,
      label: '要点总结',
      prompt: '请用三条以内的要点总结上面的回答。',
      intent: 'summarize',
    });
  }

  const normalized = raw.map((item) => ({
    ...item,
    id: clip(item.id, 80),
    label: clip(item.label, MAX_FOLLOWUP_LABEL_CHARS),
    prompt: clip(item.prompt, MAX_FOLLOWUP_PROMPT_CHARS),
  }));
  return sanitizeSuggestedFollowups(normalized);
}
