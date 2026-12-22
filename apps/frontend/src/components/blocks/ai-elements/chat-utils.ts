import {
  resolveEntityStatusMeta,
  type ContextReference,
  type ContextReferenceLocator,
  type ConversationDto,
  type MessageDto,
} from '@studio/contracts';
import { formatMessageTime } from '../../../lib/format-time';

export interface ConversationTimeGroup {
  key: 'pinned' | 'today' | 'yesterday' | 'last7d' | 'older';
  label: string;
  items: ConversationDto[];
}

export interface KpiMetricItem {
  key: string;
  label: string;
  value: string;
  tone?: 'default' | 'warning' | 'danger' | 'success';
}

export interface ChartDataPoint {
  label: string;
  value: number;
  formattedValue: string;
}

export interface ClarificationFieldSpec {
  key: string;
  label: string;
  placeholder: string;
  presets?: string[];
}

export interface ClarificationPromptSpec {
  title: string;
  description: string;
  fields: ClarificationFieldSpec[];
}

export interface SourceCitationItem {
  id: string;
  index: number;
  kind: 'node' | 'execution' | 'artifact' | 'entity' | 'attachment';
  label: string;
  detail?: string;
  targetId: string;
  runId?: string;
  attempt?: number;
  invocationId?: string;
  nodeLabel?: string;
  round?: number;
  dataRevision?: string | number;
  excerpt?: string;
  metrics?: Array<{ label: string; value: string }>;
  entityType?: string;
  nodeId?: string;
  mimeType?: string;
  sizeBytes?: number;
  version?: number;
  locator?: ContextReferenceLocator;
  payload?: Record<string, unknown>;
}

/** 将文件/执行定位信息格式化为可读文本（供来源 Popover 与文件预览定位条复用） */
export function formatCitationLocator(locator?: ContextReferenceLocator | null): string {
  if (!locator) return '';
  const parts: string[] = [];
  if (locator.sheet) {
    parts.push(locator.range ? `${locator.sheet} · ${locator.range}` : locator.sheet);
  } else if (locator.range) {
    parts.push(locator.range);
  }
  if (locator.page) parts.push(`第 ${locator.page} 页`);
  if (locator.jsonPath) parts.push(`JSON 路径 ${locator.jsonPath}`);
  if (locator.heading) parts.push(`标题「${locator.heading}」`);
  if (locator.lineStart || locator.lineEnd) {
    const start = locator.lineStart ?? 1;
    const end = locator.lineEnd ?? start;
    parts.push(start === end ? `第 ${start} 行` : `第 ${start}–${end} 行`);
  }
  if (locator.nodeId) {
    parts.push(
      locator.attempt ? `节点 ${locator.nodeId} · 第 ${locator.attempt} 轮` : `节点 ${locator.nodeId}`,
    );
  }
  return parts.join(' · ');
}

/**
 * 将来源引用转为统一 ContextReference：
 * - artifact → kind=artifact（含 runId/version/locator）
 * - execution/entity → kind=run（执行节点含 nodeId/invocationId/attempt）
 * 缺少必要资源标识时返回 null，不构造无法校验的伪引用。
 */
export function citationToContextReference(
  citation: SourceCitationItem,
): ContextReference | null {
  const excerpt = citation.excerpt?.slice(0, 400);
  if (citation.kind === 'artifact') {
    if (!citation.targetId) return null;
    return {
      kind: 'artifact',
      sourceId: citation.targetId,
      label: citation.label,
      ...(excerpt ? { excerpt } : {}),
      ...(citation.runId ? { runId: citation.runId } : {}),
      ...(citation.version !== undefined ? { version: citation.version } : {}),
      ...(citation.locator ? { locator: citation.locator } : {}),
    };
  }
  if (!citation.runId) return null;
  if (citation.kind === 'execution' || citation.kind === 'node') {
    return {
      kind: 'run',
      sourceId: citation.runId,
      runId: citation.runId,
      label: citation.nodeLabel ?? citation.label,
      ...(excerpt ? { excerpt } : {}),
      locator: {
        nodeId: citation.targetId,
        ...(citation.invocationId ? { invocationId: citation.invocationId } : {}),
        ...(citation.attempt ? { attempt: citation.attempt } : {}),
      },
    };
  }
  if (citation.kind === 'entity') {
    const payloadText = citation.payload
      ? Object.entries(citation.payload)
          .map(([key, value]) => `${key}: ${String(value)}`)
          .join('；')
      : undefined;
    const entityExcerpt = excerpt ?? payloadText;
    return {
      kind: 'run',
      sourceId: citation.runId,
      runId: citation.runId,
      label: citation.label,
      ...(entityExcerpt ? { excerpt: entityExcerpt.slice(0, 400) } : {}),
    };
  }
  return null;
}

export interface BusinessFieldItem {
  label: string;
  value: string;
  rawKey?: string;
}

export interface BusinessSectionInput {
  title: string;
  fields: BusinessFieldItem[];
}

export interface BusinessTableInput {
  title?: string;
  columns: string[];
  rows: string[][];
}

const TOOL_LABELS: Record<string, string> = {
  get_workflow_status: '查询流程进度',
  get_workflow_result: '查询执行结论',
  get_workflow_node_detail: '下钻核查节点明细',
  cancel_workflow: '取消后台流程',
  provide_human_input: '提交人工审批决策',
  query_business_context: '查询业务上下文',
  query_outbound_batch: '查询出库批次台账',
  query_outbound_batch_detail: '查询出库批次明细',
  query_outbound_batch_ledger: '拉取出库与开票台账',
  calculate_discrepancy: '计算出库差异率',
  check_outbound_policy: '核验出库合规策略',
  verify_outbound_maintenance: '复核维护与异常明细',
  sync_outbound_batch: '同步修正出库台账',
  sync_outbound_invoice_ledger: '补录开票台账',
  submit_outbound_approval: '提交出库差异审批',
  submit_idempotent_approval_order: '幂等提交审批单',
  submit_approval_order: '提交业务审批单',
  submit_approval: '提交审批申请',
  generate_report: '生成业务核验报告',
  dispatch_workflow: '调度后台业务流程',
  read_attachment: '读取附件',
};

export function formatToolDisplayName(toolName: string): string {
  if (TOOL_LABELS[toolName]) return TOOL_LABELS[toolName];
  if (toolName.startsWith('start_workflow_')) {
    return '调度后台业务流程';
  }
  return toolName;
}

export function extractEntityCitationsFromOutput(
  output: Record<string, unknown> | null | undefined,
  runId?: string,
  startIndex = 1,
): SourceCitationItem[] {
  if (!output) return [];
  const items: SourceCitationItem[] = [];
  const approvalObj =
    output.approval && typeof output.approval === 'object'
      ? (output.approval as Record<string, unknown>)
      : output;
  const calcObj =
    output.calc && typeof output.calc === 'object'
      ? (output.calc as Record<string, unknown>)
      : output;

  const approvalId =
    typeof approvalObj.approvalId === 'string' && approvalObj.approvalId.trim()
      ? approvalObj.approvalId.trim()
      : typeof approvalObj.approvalOrderId === 'string' && approvalObj.approvalOrderId.trim()
        ? approvalObj.approvalOrderId.trim()
        : typeof output.approvalId === 'string' && output.approvalId.trim()
          ? output.approvalId.trim()
          : null;
  const batchId =
    typeof calcObj.batchId === 'string' && calcObj.batchId.trim()
      ? calcObj.batchId.trim()
      : typeof output.batchId === 'string' && output.batchId.trim()
        ? output.batchId.trim()
        : null;
  const discrepancyRate =
    typeof calcObj.discrepancyRate === 'number'
      ? calcObj.discrepancyRate
      : typeof output.discrepancyRate === 'number'
        ? output.discrepancyRate
        : undefined;
  const shippedQty =
    typeof calcObj.shippedQty === 'number'
      ? calcObj.shippedQty
      : typeof output.shippedQty === 'number'
        ? output.shippedQty
        : undefined;
  const billedQty =
    typeof calcObj.billedQty === 'number'
      ? calcObj.billedQty
      : typeof output.billedQty === 'number'
        ? output.billedQty
        : undefined;

  const formatApprovalStatus = (raw: unknown): string => {
    if (typeof raw !== 'string' || !raw.trim()) return resolveEntityStatusMeta('submitted').label;
    return resolveEntityStatusMeta(raw).label;
  };

  if (approvalId) {
    const statusLabel = formatApprovalStatus(approvalObj.status);
    items.push({
      id: `entity:approval:${approvalId}`,
      index: startIndex + items.length,
      kind: 'entity',
      label: `审批单 ${approvalId}`,
      detail: statusLabel,
      targetId: approvalId,
      runId,
      entityType: 'approval',
      payload: {
        审批单号: approvalId,
        ...(batchId ? { 关联批次: batchId } : {}),
        审批状态: statusLabel,
        ...(discrepancyRate !== undefined
          ? { 核验差异率: `${(discrepancyRate * 100).toFixed(2)}%` }
          : {}),
      },
    });
  }

  if (batchId) {
    items.push({
      id: `entity:batch:${batchId}`,
      index: startIndex + items.length,
      kind: 'entity',
      label: `批次 ${batchId}`,
      detail:
        discrepancyRate !== undefined
          ? `差异率 ${(discrepancyRate * 100).toFixed(2)}%`
          : '业务批次',
      targetId: batchId,
      runId,
      entityType: 'batch',
      payload: {
        批次号: batchId,
        ...(shippedQty !== undefined ? { 实发数量: shippedQty } : {}),
        ...(billedQty !== undefined ? { 开票数量: billedQty } : {}),
        ...(discrepancyRate !== undefined
          ? { 差异率: `${(discrepancyRate * 100).toFixed(2)}%` }
          : {}),
      },
    });
  }

  return items;
}

export function formatToolSummaryLabel(summary?: string): string {
  if (!summary) return '';
  if (summary === 'accepted') return '已受理并启动';
  if (summary === 'missing_parameters') return '需补充关键参数';
  if (summary === 'completed') return '执行完成';
  if (summary === 'failed' || summary === 'error') return '执行异常';
  return summary;
}

export function formatDurationLabel(durationMs?: number | null): string {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '';
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }
  return `${(durationMs / 1000).toFixed(durationMs < 10_000 ? 1 : 0)}s`;
}

export function formatMessageTimestamp(iso?: string): string {
  return formatMessageTime(iso);
}

export function groupConversationsByTime(
  conversations: ConversationDto[],
  now: Date = new Date(),
): ConversationTimeGroup[] {
  // 按统一本地日历日计算边界（避免 DST 切换或单纯减去 24h 导致的跨天归属偏差）
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  const startOfLast7d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).getTime();

  // 按 Conversation ID 去重，保留最近有效活动时间（或置顶态），保证每个会话仅归属一个分组
  const dedupedMap = new Map<string, ConversationDto>();
  for (const conv of conversations) {
    const existing = dedupedMap.get(conv.id);
    if (!existing) {
      dedupedMap.set(conv.id, conv);
      continue;
    }
    const existingTs = new Date(existing.updatedAt || existing.createdAt).getTime();
    const nextTs = new Date(conv.updatedAt || conv.createdAt).getTime();
    if (nextTs >= existingTs || (conv.pinned && !existing.pinned)) {
      dedupedMap.set(conv.id, conv);
    }
  }

  const buckets: Record<ConversationTimeGroup['key'], ConversationDto[]> = {
    pinned: [],
    today: [],
    yesterday: [],
    last7d: [],
    older: [],
  };

  for (const conv of dedupedMap.values()) {
    if (conv.pinned) {
      buckets.pinned.push(conv);
      continue;
    }
    const ts = new Date(conv.updatedAt || conv.createdAt).getTime();
    if (Number.isNaN(ts) || ts >= startOfToday) {
      buckets.today.push(conv);
    } else if (ts >= startOfYesterday) {
      buckets.yesterday.push(conv);
    } else if (ts >= startOfLast7d) {
      buckets.last7d.push(conv);
    } else {
      buckets.older.push(conv);
    }
  }

  const sortByActivityDesc = (a: ConversationDto, b: ConversationDto) =>
    new Date(b.updatedAt || b.createdAt).getTime() -
    new Date(a.updatedAt || a.createdAt).getTime();

  const order: Array<{ key: ConversationTimeGroup['key']; label: string }> = [
    { key: 'pinned', label: '置顶' },
    { key: 'today', label: '今天' },
    { key: 'yesterday', label: '昨天' },
    { key: 'last7d', label: '近 7 天' },
    { key: 'older', label: '更早' },
  ];

  return order
    .filter((entry) => buckets[entry.key].length > 0)
    .map((entry) => ({
      key: entry.key,
      label: entry.label,
      items: [...buckets[entry.key]].sort(sortByActivityDesc),
    }));
}

const KPI_LABEL_RE =
  /(差异率|差异|金额|总额|实发|开票|数量|总数|通过率|覆盖率|风险|耗时|条数|笔数|比率|比例|偏差|得分|评分|批次)/i;
const NUMERIC_VALUE_RE = /^-?[¥￥$]?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|元|万元|条|件|笔|次|ms|s)?$/i;

export function parseNumericValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !NUMERIC_VALUE_RE.test(trimmed)) return null;
  const cleaned = trimmed.replace(/[¥￥$,\s%元万条件事笔次ms]/gi, '');
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function extractKpiMetrics(sections: BusinessSectionInput[], maxItems = 4): KpiMetricItem[] {
  const candidates: Array<KpiMetricItem & { priority: number }> = [];
  const seenLabels = new Set<string>();

  for (const sec of sections) {
    for (const f of sec.fields) {
      const val = f.value.trim();
      if (!val || val.length > 28) continue;
      if (seenLabels.has(f.label)) continue;

      const isNumeric = NUMERIC_VALUE_RE.test(val);
      const isKpiLabel = KPI_LABEL_RE.test(f.label);
      const isPercent = val.includes('%');
      const isCurrency = /[¥￥$]|元/.test(val);
      if (!isNumeric && !(isKpiLabel && val.length <= 12)) continue;

      let priority = 0;
      if (isPercent) priority += 4;
      if (isCurrency) priority += 3;
      if (isKpiLabel) priority += 3;
      if (isNumeric) priority += 2;

      let tone: KpiMetricItem['tone'] = 'default';
      if (/差异率|偏差|异常|风险/i.test(f.label)) {
        const num = parseNumericValue(val);
        if (num !== null && num > 5) {
          tone = 'warning';
        } else if (num !== null && num === 0) {
          tone = 'success';
        }
      } else if (/通过|完成|正常|合规/i.test(val)) {
        tone = 'success';
      }

      seenLabels.add(f.label);
      candidates.push({
        key: `${sec.title}:${f.label}`,
        label: f.label,
        value: val,
        tone,
        priority,
      });
    }
  }

  return candidates
    .sort((a, b) => b.priority - a.priority)
    .slice(0, maxItems)
    .map(({ priority: _p, ...item }) => item);
}

export function extractChartSeries(
  tables: BusinessTableInput[],
  sections: BusinessSectionInput[],
): { title: string; points: ChartDataPoint[] } | null {
  for (const table of tables) {
    if (table.rows.length < 2 || table.rows.length > 10 || table.columns.length < 2) continue;
    let bestNumCol = -1;
    let bestPoints: ChartDataPoint[] = [];

    for (let colIdx = 1; colIdx < table.columns.length; colIdx++) {
      const pts: ChartDataPoint[] = [];
      for (const row of table.rows) {
        const label = (row[0] ?? '').trim();
        const cell = (row[colIdx] ?? '').trim();
        const num = parseNumericValue(cell);
        if (label && num !== null && num >= 0) {
          pts.push({ label, value: num, formattedValue: cell });
        }
      }
      if (pts.length >= 2 && pts.length === table.rows.length) {
        bestNumCol = colIdx;
        bestPoints = pts;
        break;
      }
    }

    if (bestNumCol >= 0 && bestPoints.some((p) => p.value > 0)) {
      return {
        title: `${table.title || '明细对比'} · ${table.columns[bestNumCol]}`,
        points: bestPoints.slice(0, 8),
      };
    }
  }

  const quantityPoints: ChartDataPoint[] = [];
  for (const sec of sections) {
    for (const f of sec.fields) {
      if (f.value.includes('%') || /[¥￥$]|元/.test(f.value)) continue;
      if (!/(数量|实发|开票|条数|笔数|件数|总量|合计)/i.test(f.label)) continue;
      const num = parseNumericValue(f.value);
      if (num !== null && num > 0) {
        quantityPoints.push({
          label: f.label,
          value: num,
          formattedValue: f.value.trim(),
        });
      }
    }
  }
  if (quantityPoints.length >= 2) {
    return {
      title: '核心数量指标对比',
      points: quantityPoints.slice(0, 6),
    };
  }
  return null;
}

export function detectClarificationPrompt(message: MessageDto): ClarificationPromptSpec | null {
  if (message.role !== 'assistant' || message.runId) return null;
  const meta = (message.metadata ?? {}) as Record<string, unknown>;
  if (meta.status === 'streaming') return null;

  const parts = Array.isArray(meta.parts) ? (meta.parts as Array<Record<string, unknown>>) : [];
  const missingTool = parts.find(
    (p) =>
      p.kind === 'tool_call' &&
      (p.summary === 'missing_parameters' ||
        (p.result &&
          typeof p.result === 'object' &&
          (p.result as Record<string, unknown>).status === 'missing_parameters')),
  );

  const missingFieldsFromTool: Array<{ key: string; label: string; description?: string }> = [];
  if (missingTool && missingTool.result && typeof missingTool.result === 'object') {
    const rawMissing = (missingTool.result as Record<string, unknown>).missingFields;
    if (Array.isArray(rawMissing)) {
      for (const item of rawMissing) {
        if (typeof item === 'string' && item.trim()) {
          const key = item.trim();
          missingFieldsFromTool.push({ key, label: key });
        } else if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const key = typeof obj.key === 'string' ? obj.key.trim() : '';
          if (!key) continue;
          const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : key;
          const description =
            typeof obj.description === 'string' && obj.description.trim()
              ? obj.description.trim()
              : undefined;
          missingFieldsFromTool.push({ key, label, description });
        }
      }
    }
  }

  if (missingFieldsFromTool.length > 0) {
    return {
      title: '补充必填参数',
      description: '请补充以下关键信息以便继续执行任务。',
      fields: missingFieldsFromTool.slice(0, 3).map((field) => ({
        key: field.key,
        label: field.label,
        placeholder: field.description ?? `请输入 ${field.label}`,
      })),
    };
  }

  return null;
}

export function buildMarkdownExportFilename(prefix: string): string {
  const safe = prefix
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);
  const stamp = new Date().toISOString().slice(0, 10);
  return `${safe || 'agent-reply'}-${stamp}.md`;
}

export function triggerMarkdownDownload(content: string, filenamePrefix: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = buildMarkdownExportFilename(filenamePrefix);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

const DRAFT_PREFIX = 'studio.chat.draft:';

export function loadDraftText(scopeKey: string): string {
  if (typeof window === 'undefined' || !scopeKey) return '';
  try {
    return window.localStorage.getItem(`${DRAFT_PREFIX}${scopeKey}`) ?? '';
  } catch {
    return '';
  }
}

export function saveDraftText(scopeKey: string, text: string): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    if (!text.trim()) {
      window.localStorage.removeItem(`${DRAFT_PREFIX}${scopeKey}`);
    } else {
      window.localStorage.setItem(`${DRAFT_PREFIX}${scopeKey}`, text);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export interface PersistedComposerDraft {
  text: string;
  quote?: { text: string; messageId: string };
}

/** 读取输入草稿（含引用）；兼容旧版本仅存纯文本的草稿格式 */
export function loadComposerDraft(scopeKey: string): PersistedComposerDraft {
  const raw = loadDraftText(scopeKey);
  if (!raw) return { text: '' };
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { text?: unknown; quote?: unknown };
      const text = typeof parsed.text === 'string' ? parsed.text : '';
      const rawQuote = parsed.quote;
      const quote =
        rawQuote &&
        typeof rawQuote === 'object' &&
        typeof (rawQuote as { text?: unknown }).text === 'string' &&
        typeof (rawQuote as { messageId?: unknown }).messageId === 'string'
          ? {
              text: (rawQuote as { text: string }).text,
              messageId: (rawQuote as { messageId: string }).messageId,
            }
          : undefined;
      return quote ? { text, quote } : { text };
    } catch {
      return { text: raw };
    }
  }
  return { text: raw };
}

/** 保存输入草稿（含引用）；无引用时保持旧纯文本格式，减少对既有草稿的破坏 */
export function saveComposerDraft(scopeKey: string, draft: PersistedComposerDraft): void {
  if (typeof window === 'undefined' || !scopeKey) return;
  try {
    const key = `${DRAFT_PREFIX}${scopeKey}`;
    if (!draft.text.trim() && !draft.quote) {
      window.localStorage.removeItem(key);
    } else if (draft.quote) {
      window.localStorage.setItem(key, JSON.stringify({ text: draft.text, quote: draft.quote }));
    } else {
      window.localStorage.setItem(key, draft.text);
    }
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export const CITE_HASH_PREFIX = '#studio-cite-';

/**
 * 仅将正文里命中真实 citations 索引的 `[1]`、`[2]` 转为安全的内部锚点链接，
 * 避开代码块、行内代码和已有 Markdown 链接，零原始 HTML 注入。
 */
export function bindInlineCitationLinks(
  content: string,
  citations: SourceCitationItem[] = [],
): string {
  if (!content || citations.length === 0) return content;
  const validIndices = new Set(citations.map((c) => c.index));
  const segments = content.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment.replace(/\[(\d+)\](?!\()/g, (match, numStr: string) => {
        const num = Number(numStr);
        if (!validIndices.has(num)) return match;
        return `[${num}](${CITE_HASH_PREFIX}${num})`;
      });
    })
    .join('');
}

/**
 * 提取一段或多段 Markdown 正文中真实引用到的 `[n]` 编号集合（跳过代码块、行内代码和已有 Markdown 链接）。
 */
export function extractCitedIndices(texts: Array<string | null | undefined>): Set<number> {
  const cited = new Set<number>();
  for (const raw of texts) {
    if (!raw) continue;
    const segments = raw.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
    for (let idx = 0; idx < segments.length; idx += 2) {
      const seg = segments[idx] ?? '';
      const regex = /\[(\d+)\](?!\()/g;
      let match: RegExpExecArray | null = regex.exec(seg);
      while (match) {
        const num = Number(match[1]);
        if (Number.isInteger(num) && num > 0) {
          cited.add(num);
        }
        match = regex.exec(seg);
      }
    }
  }
  return cited;
}

/**
 * 仅保留在可见正文中被实际引用到的来源条目；若正文未引用任何来源则返回空数组，避免底部出现无依据的「来源与依据」。
 */
export function citationPartToSourceItem(
  part: Extract<import('@studio/contracts').ConversationMessagePartDto, { kind: 'citation' }>,
  index: number,
): SourceCitationItem {
  return {
    id: part.id,
    index,
    kind: part.refType,
    label: part.label,
    detail: part.detail,
    targetId:
      part.refType === 'artifact'
        ? (part.artifactId ?? part.id)
        : part.refType === 'execution'
          ? (part.nodeId ?? part.id)
          : (part.entityId ?? part.id),
    runId: part.runId,
    attempt: part.attempt,
    invocationId: part.invocationId,
    nodeLabel: part.nodeLabel,
    round: part.round,
    dataRevision: part.dataRevision,
    excerpt: part.excerpt,
    metrics: part.metrics
      ? Object.entries(part.metrics).map(([label, value]) => ({ label, value }))
      : undefined,
    entityType: part.entityType,
    nodeId: part.nodeId,
    mimeType: part.mimeType,
    sizeBytes: part.sizeBytes,
    version: part.version,
    locator: part.locator,
    payload: part.payload,
  };
}

export function filterReferencedCitations(
  texts: Array<string | null | undefined>,
  citations: SourceCitationItem[] = [],
): SourceCitationItem[] {
  if (citations.length === 0) return [];
  const cited = extractCitedIndices(texts);
  if (cited.size === 0) return [];
  return citations.filter((item) => cited.has(item.index));
}

export interface InlineToolSelection<T extends { status: 'running' | 'completed' | 'failed' }> {
  visibleTools: T[];
  hiddenCount: number;
  hasActiveOrFailed: boolean;
}

/**
 * 工具调用展示策略（纯函数）：
 * - 只要存在运行中（running）或失败（failed）的调用，必须保留完整真实调用顺序与状态，绝不聚合隐藏；
 * - 全部完成后才允许对超出 maxCollapsed 的调用做轻量聚合（+N 项操作）。
 */
export function selectVisibleInlineTools<T extends { status: 'running' | 'completed' | 'failed' }>(
  tools: T[],
  expandedAll: boolean,
  maxCollapsed = 3,
): InlineToolSelection<T> {
  const hasActiveOrFailed = tools.some((t) => t.status === 'running' || t.status === 'failed');
  if (hasActiveOrFailed || expandedAll || tools.length <= maxCollapsed) {
    return {
      visibleTools: tools,
      hiddenCount: 0,
      hasActiveOrFailed,
    };
  }
  return {
    visibleTools: tools.slice(0, maxCollapsed),
    hiddenCount: tools.length - maxCollapsed,
    hasActiveOrFailed: false,
  };
}


