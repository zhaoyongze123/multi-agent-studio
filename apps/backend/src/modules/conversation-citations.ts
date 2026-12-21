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

const INTERNAL_ID_KEYS = new Set([
  'runId',
  'workflowId',
  'workflowVersionId',
  'nodeId',
  'invocationId',
  'artifactId',
  'conversationId',
  'applicationId',
  'messageId',
  'taskId',
]);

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

function parseExplicitPdfPage(contentText: string): number | undefined {
  const zhMatch = contentText.match(/第\s*(\d+)\s*页/);
  const enMatch = contentText.match(/\bPage\s+(\d+)\b/i);
  const raw = zhMatch?.[1] ?? enMatch?.[1];
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseExplicitSheetName(contentText: string): string | undefined {
  const sheetLine = contentText.match(/^Sheet:\s*(.+?)\s*$/im);
  const bannerLine = contentText.match(/^===\s*(.+?)\s*===\s*$/m);
  const candidate = (sheetLine?.[1] ?? bannerLine?.[1])?.trim();
  return candidate && candidate.length <= 64 ? candidate : undefined;
}

/**
 * 依据真实文件内容解析来源定位信息；无法确定具体页码或工作表时仅定位文件本身，绝不伪造默认值：
 * - PDF：仅当内容包含明确页码标记时返回 `{ page }`
 * - Excel/CSV：仅当解析出有效行列网格或明确 Sheet 标记时返回 `{ sheet?, range? }`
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
    const page = parseExplicitPdfPage(contentText);
    return page ? { locator: { page }, excerpt } : { excerpt };
  }
  if (kind === 'excel') {
    const sheet = parseExplicitSheetName(contentText);
    const lines = contentText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => Boolean(line) && !/^Sheet:\s*/i.test(line) && !/^===.*===$/.test(line))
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
    if (!sheet && !range) {
      return { excerpt };
    }
    return {
      locator: {
        ...(sheet ? { sheet } : {}),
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

function collectScalarPayload(
  record: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const payload: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(record)) {
    if (Object.keys(payload).length >= 5) break;
    if (typeof val === 'string' && val.trim()) {
      payload[key] = val.trim().slice(0, 120);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      payload[key] = val;
    } else if (typeof val === 'boolean') {
      payload[key] = val;
    }
  }
  return payload;
}

function extractRecordIdentity(
  record: Record<string, unknown>,
): { idKey: string; idValue: string } | null {
  for (const [key, val] of Object.entries(record)) {
    if (INTERNAL_ID_KEYS.has(key)) continue;
    if (typeof val !== 'string' || !val.trim()) continue;
    if (key === 'id' || key === 'code' || key.endsWith('Id') || key.endsWith('Code')) {
      return { idKey: key, idValue: val.trim() };
    }
  }
  return null;
}

/**
 * 通用领域实体引用提取器（无特定业务字段硬编码）：
 * 1. 优先读取标准 `runOutput.entities` 契约数组；
 * 2. 否则通用扫描 `runOutput` 及直接子对象中的标识字段（`id` / `code` / `*Id` / `*Code`）。
 */
function buildEntityCitations(
  runId: string,
  runOutput: Record<string, unknown> | null | undefined,
): ConversationCitationPartDto[] {
  if (!runOutput) return [];
  const citations: ConversationCitationPartDto[] = [];
  const seen = new Set<string>();

  if (Array.isArray(runOutput.entities)) {
    for (const item of runOutput.entities) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      const entityId =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : extractRecordIdentity(rec)?.idValue;
      if (!entityId || seen.has(entityId)) continue;
      seen.add(entityId);
      const entityType =
        typeof rec.type === 'string' && rec.type.trim() ? rec.type.trim() : 'entity';
      const label =
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim()
          : `${entityType} ${entityId}`;
      const detail =
        typeof rec.status === 'string' && rec.status.trim() ? rec.status.trim() : entityType;
      const rawFields =
        rec.fields && typeof rec.fields === 'object' && !Array.isArray(rec.fields)
          ? (rec.fields as Record<string, unknown>)
          : rec;
      citations.push({
        kind: 'citation',
        id: `cit_entity_${entityType}_${entityId}`,
        refType: 'entity',
        label,
        detail,
        runId,
        entityType,
        entityId,
        payload: collectScalarPayload(rawFields),
      });
    }
    return citations;
  }

  const candidates: Array<{ scope: string; record: Record<string, unknown> }> = [];
  for (const [key, val] of Object.entries(runOutput)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      candidates.push({ scope: key, record: val as Record<string, unknown> });
    }
  }
  candidates.push({ scope: 'record', record: runOutput });

  for (const { scope, record } of candidates) {
    const identity = extractRecordIdentity(record);
    if (!identity || seen.has(identity.idValue)) continue;
    seen.add(identity.idValue);
    const entityType =
      typeof record.type === 'string' && record.type.trim()
        ? record.type.trim()
        : scope;
    const displayLabel =
      (typeof record.label === 'string' && record.label.trim()) ||
      (typeof record.name === 'string' && record.name.trim()) ||
      (typeof record.title === 'string' && record.title.trim()) ||
      `${entityType} ${identity.idValue}`;
    const detail =
      typeof record.status === 'string' && record.status.trim()
        ? record.status.trim()
        : entityType;

    citations.push({
      kind: 'citation',
      id: `cit_entity_${entityType}_${identity.idValue}`,
      refType: 'entity',
      label: displayLabel,
      detail,
      runId,
      entityType,
      entityId: identity.idValue,
      payload: collectScalarPayload(record),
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
