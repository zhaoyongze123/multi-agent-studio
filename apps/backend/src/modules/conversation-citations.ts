import type {
  ContextReference,
  ContextReferenceLocator,
  ConversationCitationPartDto,
  RunSnapshot,
} from '@studio/contracts';

export interface RunArtifactRecord {
  id: string;
  runId: string;
  nodeId: string;
  attempt: number;
  name: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  contentText: string;
}

export interface BuildRunCitationsInput {
  runId: string;
  workflowName?: string | null;
  snapshot: RunSnapshot | null;
  runOutput?: Record<string, unknown> | null;
  artifacts?: RunArtifactRecord[];
}

const MAX_CITATIONS = 12;
const MAX_CITATION_EXCERPT_CHARS = 300;

function truncateExcerpt(raw: string, max = MAX_CITATION_EXCERPT_CHARS): string | undefined {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return undefined;
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

function columnLetter(index: number): string {
  let n = index;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

function countLines(contentText: string): number {
  if (!contentText) return 0;
  return contentText.split(/\r?\n/).length;
}

function detectKind(
  name: string,
  mimeType: string,
): 'pdf' | 'excel' | 'markdown' | 'json' | 'code' {
  const lowerName = name.toLowerCase();
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('pdf') || lowerName.endsWith('.pdf')) return 'pdf';
  if (
    lowerMime.includes('csv') ||
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('excel') ||
    /\.(csv|tsv|xlsx|xls)$/i.test(lowerName)
  ) {
    return 'excel';
  }
  if (lowerMime.includes('markdown') || lowerName.endsWith('.md')) return 'markdown';
  if (lowerMime.includes('json') || lowerName.endsWith('.json')) return 'json';
  return 'code';
}

/**
 * 按文件格式解析来源定位信息：
 * - PDF：页码（默认第 1 页）
 * - Excel/CSV：Sheet + 行列范围（A1:D10）
 * - Markdown：首个标题 + 行范围
 * - JSON：JSON Path（根路径 $）
 * - 代码/文本：行号范围
 */
export function buildFileLocator(
  name: string,
  mimeType: string,
  contentText: string,
): { locator?: ContextReferenceLocator; excerpt?: string } {
  const excerpt = truncateExcerpt(contentText);
  const kind = detectKind(name, mimeType);
  if (kind === 'pdf') {
    return { locator: { page: 1 }, excerpt };
  }
  if (kind === 'excel') {
    const lines = contentText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 500);
    const delimiter = name.toLowerCase().endsWith('.tsv') ? '\t' : ',';
    let maxColumns = 0;
    for (const line of lines.slice(0, 50)) {
      const cells = line.split(delimiter).length;
      if (cells > maxColumns) maxColumns = cells;
    }
    const hasReliableGrid = lines.length > 0 && maxColumns > 1;
    const range =
      hasReliableGrid && lines.length <= 500
        ? `A1:${columnLetter(maxColumns)}${lines.length}`
        : undefined;
    return {
      locator: {
        sheet: 'Sheet1',
        ...(range ? { range } : {}),
      },
      excerpt,
    };
  }
  const totalLines = countLines(contentText);
  if (kind === 'markdown') {
    const headingMatch = contentText.match(/^#{1,6}\s+(.+?)\s*$/m);
    const heading = headingMatch?.[1]?.trim().slice(0, 200);
    return {
      locator: {
        ...(heading ? { heading } : {}),
        ...(totalLines > 0 ? { lineStart: 1, lineEnd: totalLines } : {}),
      },
      excerpt,
    };
  }
  if (kind === 'json') {
    return { locator: { jsonPath: '$' }, excerpt };
  }
  return {
    locator: totalLines > 0 ? { lineStart: 1, lineEnd: totalLines } : undefined,
    excerpt,
  };
}

function pickMetrics(
  output: Record<string, unknown> | undefined,
): Record<string, string> | undefined {
  if (!output) return undefined;
  const metrics: Record<string, string> = {};
  for (const [key, value] of Object.entries(output)) {
    if (Object.keys(metrics).length >= 6) break;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const text = String(value).trim();
      if (text) metrics[key] = text;
    }
  }
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

/** 依据真实 Run 快照中的节点执行记录建立执行来源引用（含 runId/nodeId/invocationId/attempt/round）。 */
function buildExecutionCitations(
  runId: string,
  snapshot: RunSnapshot | null,
): ConversationCitationPartDto[] {
  if (!snapshot) return [];
  const invocations = Object.values(snapshot.invocations ?? {});
  const citations: ConversationCitationPartDto[] = [];

  for (const node of Object.values(snapshot.nodes ?? {})) {
    if (node.status !== 'succeeded' && node.status !== 'failed') continue;
    const attemptNo = node.currentAttempt || node.attempts[node.attempts.length - 1]?.attempt || 1;
    const attempt =
      node.attempts.find((a) => a.attempt === attemptNo) ?? node.attempts[node.attempts.length - 1];
    const invocation =
      invocations
        .filter((inv) => inv.nodeId === node.nodeId)
        .sort((a, b) => (b.attempt ?? 0) - (a.attempt ?? 0) || b.firstSeq - a.firstSeq)[0] ?? null;

    const outputSummary =
      attempt?.output && typeof attempt.output.summary === 'string'
        ? attempt.output.summary
        : undefined;
    const excerpt = truncateExcerpt(
      outputSummary || attempt?.streamingText || attempt?.error || '',
    );
    const dataRevisionRaw = attempt?.output?.dataRevision;
    const dataRevision =
      typeof dataRevisionRaw === 'number' || typeof dataRevisionRaw === 'string'
        ? dataRevisionRaw
        : undefined;
    const label = invocation?.name?.trim() || node.nodeId;

    citations.push({
      kind: 'citation',
      id: `cit_exec_${runId}_${node.nodeId}_${attemptNo}`,
      refType: 'execution',
      label,
      detail: `第 ${attemptNo} 轮`,
      runId,
      nodeId: node.nodeId,
      nodeLabel: label,
      ...(invocation?.invocationId ? { invocationId: invocation.invocationId } : {}),
      attempt: attemptNo,
      round: invocation?.attempt ?? attemptNo,
      ...(dataRevision !== undefined ? { dataRevision } : {}),
      ...(excerpt ? { excerpt } : {}),
      ...(attempt?.output ? { metrics: pickMetrics(attempt.output) } : {}),
    });
  }
  return citations;
}

/** 依据真实产物表记录建立数据来源引用（含版本与按格式解析的定位信息）。 */
function buildArtifactCitations(
  runId: string,
  artifacts: RunArtifactRecord[],
): ConversationCitationPartDto[] {
  const latestByName = new Map<string, RunArtifactRecord>();
  for (const art of artifacts) {
    const prev = latestByName.get(art.name);
    if (!prev || art.version >= prev.version) {
      latestByName.set(art.name, art);
    }
  }
  const citations: ConversationCitationPartDto[] = [];
  for (const art of latestByName.values()) {
    const { locator, excerpt } = buildFileLocator(art.name, art.mimeType, art.contentText);
    citations.push({
      kind: 'citation',
      id: `cit_art_${art.id}`,
      refType: 'artifact',
      label: art.name,
      detail: `v${art.version}`,
      runId,
      artifactId: art.id,
      nodeId: art.nodeId,
      attempt: art.attempt,
      version: art.version,
      mimeType: art.mimeType,
      sizeBytes: art.sizeBytes,
      ...(excerpt ? { excerpt } : {}),
      ...(locator ? { locator } : {}),
    });
  }
  return citations;
}

function resolveEntityStatusLabel(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '已提交';
  const status = raw.trim().toLowerCase();
  const labels: Record<string, string> = {
    submitted: '已提交',
    pending: '待审批',
    approved: '已通过',
    rejected: '已驳回',
    passed: '已通过',
    failed: '未通过',
  };
  return labels[status] ?? raw.trim();
}

/** 从真实 Run 输出提取业务实体引用（审批单/批次），仅使用实际存在的字段，不解析模型正文。 */
function buildEntityCitations(
  runId: string,
  runOutput: Record<string, unknown> | null | undefined,
): ConversationCitationPartDto[] {
  if (!runOutput) return [];
  const approvalObj =
    runOutput.approval && typeof runOutput.approval === 'object'
      ? (runOutput.approval as Record<string, unknown>)
      : runOutput;
  const calcObj =
    runOutput.calc && typeof runOutput.calc === 'object'
      ? (runOutput.calc as Record<string, unknown>)
      : runOutput;

  const pickString = (...values: unknown[]): string | null => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  const pickNumber = (...values: unknown[]): number | undefined => {
    for (const value of values) {
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
    return undefined;
  };

  const approvalId = pickString(
    approvalObj.approvalId,
    approvalObj.approvalOrderId,
    runOutput.approvalId,
    runOutput.approvalOrderId,
  );
  const batchId = pickString(calcObj.batchId, runOutput.batchId);
  const discrepancyRate = pickNumber(calcObj.discrepancyRate, runOutput.discrepancyRate);
  const shippedQty = pickNumber(calcObj.shippedQty, runOutput.shippedQty);
  const billedQty = pickNumber(calcObj.billedQty, runOutput.billedQty);

  const citations: ConversationCitationPartDto[] = [];
  if (approvalId) {
    const statusLabel = resolveEntityStatusLabel(approvalObj.status ?? runOutput.status);
    citations.push({
      kind: 'citation',
      id: `cit_entity_approval_${approvalId}`,
      refType: 'entity',
      label: `审批单 ${approvalId}`,
      detail: statusLabel,
      runId,
      entityType: 'approval',
      entityId: approvalId,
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
    citations.push({
      kind: 'citation',
      id: `cit_entity_batch_${batchId}`,
      refType: 'entity',
      label: `批次 ${batchId}`,
      detail:
        discrepancyRate !== undefined
          ? `差异率 ${(discrepancyRate * 100).toFixed(2)}%`
          : '业务批次',
      runId,
      entityType: 'batch',
      entityId: batchId,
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
  return citations;
}

/**
 * 依据真实执行结果建立来源引用：
 * 执行节点、产物（含版本与文件定位）、业务实体均来自服务端持久化记录，
 * 绝不解析模型生成正文来构造可点击的 artifactId/runId。
 */
export function buildRunCitations(input: BuildRunCitationsInput): ConversationCitationPartDto[] {
  const execution = buildExecutionCitations(input.runId, input.snapshot);
  const artifact = buildArtifactCitations(input.runId, input.artifacts ?? []);
  const entity = buildEntityCitations(input.runId, input.runOutput);
  return [...execution, ...artifact, ...entity].slice(0, MAX_CITATIONS);
}

/**
 * 将服务端来源引用转换为统一 ContextReference，用于来源追问与推荐追问引用；
 * 来源缺少必要标识时返回 null，不构造无法校验的伪引用。
 */
export function citationToContextReference(
  citation: ConversationCitationPartDto,
): ContextReference | null {
  const excerpt = citation.excerpt?.slice(0, 400);
  if (citation.refType === 'artifact') {
    if (!citation.artifactId) return null;
    return {
      kind: 'artifact',
      sourceId: citation.artifactId,
      label: citation.label,
      ...(excerpt ? { excerpt } : {}),
      ...(citation.runId ? { runId: citation.runId } : {}),
      ...(citation.version !== undefined ? { version: citation.version } : {}),
      ...(citation.locator ? { locator: citation.locator } : {}),
    };
  }
  if (!citation.runId) return null;
  if (citation.refType === 'execution') {
    const nodeId = citation.nodeId;
    return {
      kind: 'run',
      sourceId: citation.runId,
      runId: citation.runId,
      label: citation.nodeLabel ?? citation.label,
      ...(excerpt ? { excerpt } : {}),
      locator: {
        ...(nodeId ? { nodeId } : {}),
        ...(citation.invocationId ? { invocationId: citation.invocationId } : {}),
        ...(citation.attempt ? { attempt: citation.attempt } : {}),
      },
    };
  }
  const entityExcerpt =
    excerpt ??
    (citation.payload
      ? Object.entries(citation.payload)
          .map(([key, value]) => `${key}: ${String(value)}`)
          .join('；')
      : undefined);
  return {
    kind: 'run',
    sourceId: citation.runId,
    runId: citation.runId,
    label: citation.label,
    ...(entityExcerpt ? { excerpt: entityExcerpt.slice(0, 400) } : {}),
  };
}
