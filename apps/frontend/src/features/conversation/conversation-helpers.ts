import type {
  ContextReference,
  ConversationMessagePartDto,
  MessageDto,
} from '@studio/contracts';
import type { MessageFeedbackRating } from '@/components/blocks/ai-elements/MessageActionBar';
import type { WorkspaceTab } from './TabbedSideWorkspace';

export const FIXED_WORKSPACE_TABS: WorkspaceTab[] = [
  { id: 'files', kind: 'files', title: '产物与附件', closable: false },
  { id: 'runs', kind: 'runs', title: '执行记录', closable: false },
];

export const PANEL_WIDTH_STORAGE_KEY = 'studio.workspace.panelSize';

/** 每次逻辑发送生成一个幂等键，重复提交同一请求时服务端复用已有消息与任务 */
export function createClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const MAX_QUOTE_EXCERPT_CHARS = 4000;

/** 与 assistant-ui QuoteInfo 结构兼容的引用快照 */
export interface ConversationQuote {
  text: string;
  messageId: string;
}

/** 从 assistant-ui AppendMessage.metadata.custom.quote 中提取引用信息 */
export function readAppendQuote(append: unknown): ConversationQuote | null {
  const custom = (
    append as { metadata?: { custom?: { quote?: unknown } } } | null | undefined
  )?.metadata?.custom;
  const raw = custom?.quote;
  if (!raw || typeof raw !== 'object') return null;
  const quote = raw as { text?: unknown; messageId?: unknown };
  if (typeof quote.text !== 'string' || typeof quote.messageId !== 'string') return null;
  const text = quote.text.trim().slice(0, MAX_QUOTE_EXCERPT_CHARS);
  const messageId = quote.messageId.trim();
  if (!text || !messageId) return null;
  return { text, messageId };
}

/** 将引用快照转换为 PR1 消息引用契约（kind=message），来源与摘录由服务端二次校验 */
export function buildQuoteReference(quote: ConversationQuote): ContextReference {
  return {
    kind: 'message',
    sourceId: quote.messageId,
    excerpt: quote.text.slice(0, MAX_QUOTE_EXCERPT_CHARS),
  };
}

/** 从已持久化用户消息的 references 中提取用于原生 MessagePrimitive.Quote 展示的引用 */
export function readPersistedMessageQuote(msg?: MessageDto): ConversationQuote | null {
  const ref = msg?.references?.find(
    (item) =>
      item.kind === 'message' &&
      typeof item.sourceId === 'string' &&
      typeof item.excerpt === 'string' &&
      item.excerpt.trim().length > 0,
  );
  if (!ref || !ref.excerpt) return null;
  return { text: ref.excerpt, messageId: ref.sourceId };
}

export const MIN_PANEL_PERCENT = 28;
export const MAX_PANEL_PERCENT = 68;
export const DEFAULT_PANEL_PERCENT = 42;

/** 工作区宽度百分比统一钳制在可读范围内（28%–68%） */
export function clampPanelPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PANEL_PERCENT;
  return Math.min(MAX_PANEL_PERCENT, Math.max(MIN_PANEL_PERCENT, value));
}

export function readSavedPanelPercent(): number {
  if (typeof window === 'undefined') return DEFAULT_PANEL_PERCENT;
  const raw = Number(window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY));
  if (Number.isFinite(raw) && raw >= MIN_PANEL_PERCENT && raw <= MAX_PANEL_PERCENT) return raw;
  return DEFAULT_PANEL_PERCENT;
}

export function savePanelPercent(value: number): number {
  const clamped = clampPanelPercent(value);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(Math.round(clamped)));
  }
  return clamped;
}

export function readMessageParts(msg?: MessageDto): ConversationMessagePartDto[] {
  const raw = msg?.metadata?.parts;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (p): p is ConversationMessagePartDto =>
      Boolean(p) &&
      typeof p === 'object' &&
      typeof (p as { kind?: unknown }).kind === 'string',
  );
}

export function readMessageFeedback(msg?: MessageDto): MessageFeedbackRating {
  const raw = msg?.metadata?.feedback as { rating?: unknown } | undefined;
  if (raw?.rating === 'up' || raw?.rating === 'down') return raw.rating;
  return null;
}

export function readMessageDurationMs(msg?: MessageDto): number | undefined {
  const raw = msg?.metadata?.durationMs;
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

export function normalizeMessageParts(
  msg: MessageDto,
  fallbackWorkflowName?: string | null,
): ConversationMessagePartDto[] {
  const rawParts = readMessageParts(msg);
  const parts: ConversationMessagePartDto[] = [...rawParts];

  const hasTextPart = parts.some((p) => p.kind === 'text' && p.text.trim().length > 0);
  const hasWorkflowPart = parts.some((p) => p.kind === 'workflow_call');

  if (msg.runId && !hasWorkflowPart) {
    parts.push({
      kind: 'workflow_call',
      callId: `wf_${msg.runId}`,
      toolName: 'start_workflow',
      workflowId: msg.runId,
      workflowName: fallbackWorkflowName?.trim() || '协作流程',
      runId: msg.runId,
      status: 'completed',
    });
  }

  if (!hasTextPart && msg.content.trim().length > 0) {
    const firstWorkflowIdx = parts.findIndex((p) => p.kind === 'workflow_call');
    const textPart: ConversationMessagePartDto = {
      kind: 'text',
      id: `part_fallback_${msg.id}`,
      phase: firstWorkflowIdx >= 0 ? 'intro' : 'reply',
      text: msg.content,
    };
    if (firstWorkflowIdx >= 0) {
      parts.splice(firstWorkflowIdx, 0, textPart);
    } else {
      parts.unshift(textPart);
    }
  }

  return parts;
}
