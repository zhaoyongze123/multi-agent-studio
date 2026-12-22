import type { ConversationMessagePartDto } from '@studio/contracts';
import {
  citationPartToSourceItem,
  filterReferencedCitations,
  type SourceCitationItem,
} from '@/components/blocks/ai-elements/chat-utils';

export type MessagePartSurface = 'business' | 'diagnostic';

type CitationPart = Extract<ConversationMessagePartDto, { kind: 'citation' }>;

/**
 * 统一消息业务投影规则（正式 Chat 与 Playground 共用）：
 * - 业务视图中 workflow_call 卡片已承载工作流启动状态，剔除同 callId 的底层 tool_call；
 * - 存在有效主文本时剔除 fallback_summary，避免双重摘要；
 * - 业务视图中正文/协作内容在前、产物随后、来源引用最后，引用在 UI 中统一汇聚为来源条；
 * - 诊断视图保持原始 parts 顺序，便于排查真实执行细节。
 */
export function projectMessagePartsForRender(
  parts: readonly ConversationMessagePartDto[],
  options: { surface?: MessagePartSurface } = {},
): ConversationMessagePartDto[] {
  const surface = options.surface ?? 'business';
  const workflowCallIds = new Set<string>();
  for (const part of parts) {
    if (part.kind === 'workflow_call' && part.callId) workflowCallIds.add(part.callId);
  }
  const hasPrimaryText = parts.some(
    (part) => part.kind === 'text' && part.phase !== 'fallback_summary' && part.text.trim().length > 0,
  );
  const filtered = parts.filter((part) => {
    if (part.kind === 'tool_call' && surface === 'business' && workflowCallIds.has(part.callId)) {
      return false;
    }
    if (part.kind === 'text' && part.phase === 'fallback_summary' && hasPrimaryText) {
      return false;
    }
    return true;
  });
  if (surface !== 'business') return filtered;

  const content: ConversationMessagePartDto[] = [];
  const artifacts: ConversationMessagePartDto[] = [];
  const citations: ConversationMessagePartDto[] = [];
  for (const part of filtered) {
    if (part.kind === 'artifact') artifacts.push(part);
    else if (part.kind === 'citation') citations.push(part);
    else content.push(part);
  }
  return [...content, ...artifacts, ...citations];
}

/** 同一消息已展示非空自然语言正文时，隐藏 structured_result 的重复 headline。 */
export function shouldHideStructuredResultHeadline(
  parts: readonly ConversationMessagePartDto[],
): boolean {
  return parts.some((part) => part.kind === 'text' && part.text.trim().length > 0);
}

/**
 * 来源证据汇聚：抽取 citation parts 并转换为来源项。
 * 业务视图优先保留正文 [n] 实际引用的来源；若正文未写编号但服务端提供了可核验来源，则全部保留。
 */
export function collectVisibleCitations(
  parts: readonly ConversationMessagePartDto[],
  options: { surface?: MessagePartSurface } = {},
): SourceCitationItem[] {
  const surface = options.surface ?? 'business';
  const citationParts = parts.filter((part): part is CitationPart => part.kind === 'citation');
  if (citationParts.length === 0) return [];
  const items = citationParts.map((part, index) => citationPartToSourceItem(part, index + 1));
  if (surface !== 'business') return items;
  const textParts = parts
    .filter((part): part is Extract<ConversationMessagePartDto, { kind: 'text' }> => part.kind === 'text')
    .map((part) => part.text);
  const referenced = filterReferencedCitations(textParts, items);
  return referenced.length > 0 ? referenced : items;
}
