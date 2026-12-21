import {
  ENTITY_STATUS_TAXONOMY,
  resolveEntityStatusMeta,
  type ArtifactRefDto,
} from '@studio/contracts';
import type {
  FieldBadgeTone,
  FieldColumnPresentation,
  FieldFormat,
  FieldThresholdRule,
  PresentationSurface,
  VariableDef,
  WorkflowDSL,
} from '@studio/workflow-dsl';

export interface BusinessFieldItem {
  key: string;
  rawKey?: string;
  label: string;
  value: string;
  importance?: 'hero' | 'standard' | 'detail';
  tone?: 'default' | 'success' | 'warning' | 'danger';
  order?: number;
}

export interface BusinessSection {
  key: string;
  label: string;
  fields: BusinessFieldItem[];
}

export interface BusinessTableSection {
  key: string;
  rawKey?: string;
  label: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string>>;
}

export interface BusinessBadge {
  key: string;
  label: string;
  value: string;
  tone: FieldBadgeTone;
}

export interface BusinessEntityItem {
  entityType: string;
  entityId: string;
  title: string;
  status: string;
  tone: FieldBadgeTone;
  fieldKey: string;
  statusKey?: string;
}

export interface BusinessPresentation {
  headline: string | null;
  heroMetrics: BusinessFieldItem[];
  standardFields: BusinessFieldItem[];
  technicalFields: BusinessFieldItem[];
  entities: BusinessEntityItem[];
  sections: BusinessSection[];
  tables: BusinessTableSection[];
  badges: BusinessBadge[];
  primaryArtifact?: ArtifactRefDto;
  secondaryArtifacts: ArtifactRefDto[];
}

const NARRATIVE_KEYS = new Set([
  'summary',
  'message',
  'feedback',
  'conclusion',
  'headline',
  'report',
  'text',
  'content',
]);

/**
 * 平台级技术元数据字段（默认归入技术视图，仅在执行详情 Inspector 展示，不进入业务 Chat 主视图）
 */
const DEFAULT_TECHNICAL_KEYS = new Set([
  'model',
  'finishReason',
  'llmModel',
  'protocolDiagnostics',
  'idempotentReused',
  'idempotentHit',
  'dataRevision',
  'attempt',
  'executionId',
  'invocationId',
  'traceId',
  'rawJson',
]);

export interface ScalarFormatOptions {
  unit?: string;
  precision?: number;
  badges?: Record<string, { label: string; tone: FieldBadgeTone }>;
}

export function formatScalarValue(
  value: unknown,
  format?: FieldFormat,
  opts?: ScalarFormatOptions,
): string {
  if (value === null || value === undefined) return '';

  if (opts?.badges) {
    const key = String(value).trim();
    const matched = opts.badges[key] ?? opts.badges[key.toLowerCase()];
    if (matched) return matched.label;
  }

  if (typeof value === 'boolean') {
    return value ? '是' : '否';
  }
  if (typeof value === 'number') {
    const unitSuffix = opts?.unit ? ` ${opts.unit}` : '';
    if (format === 'percent') {
      const decimals = opts?.precision ?? 2;
      return `${(value * 100).toFixed(decimals)}%`;
    }
    if (format === 'currency') {
      const formatted =
        typeof opts?.precision === 'number'
          ? value.toLocaleString('zh-CN', {
              minimumFractionDigits: opts.precision,
              maximumFractionDigits: opts.precision,
            })
          : value.toLocaleString('zh-CN');
      return `¥${formatted}`;
    }
    if (format === 'number') {
      const formatted =
        typeof opts?.precision === 'number'
          ? value.toLocaleString('zh-CN', {
              minimumFractionDigits: opts.precision,
              maximumFractionDigits: opts.precision,
            })
          : value.toLocaleString('zh-CN');
      return `${formatted}${unitSuffix}`;
    }
    const base =
      typeof opts?.precision === 'number' ? value.toFixed(opts.precision) : String(value);
    return `${base}${unitSuffix}`;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (format === 'status' || normalized in ENTITY_STATUS_TAXONOMY) {
      return resolveEntityStatusMeta(value).label;
    }
    return value;
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

/**
 * 纯声明式数值阈值着色彩：仅依据 DSL presentation.thresholds 求值，不做字段名正则硬编码。
 */
export function evaluateThresholdTone(
  rawVal: unknown,
  thresholds?: FieldThresholdRule[],
): 'default' | 'success' | 'warning' | 'danger' {
  if (typeof rawVal !== 'number' || !thresholds || thresholds.length === 0) {
    return 'default';
  }
  for (const rule of thresholds) {
    const matched =
      (rule.op === 'eq' && rawVal === rule.value) ||
      (rule.op === 'lte' && rawVal <= rule.value) ||
      (rule.op === 'lt' && rawVal < rule.value) ||
      (rule.op === 'gte' && rawVal >= rule.value) ||
      (rule.op === 'gt' && rawVal > rule.value);
    if (matched) {
      return rule.tone === 'info' ? 'default' : rule.tone;
    }
  }
  return 'default';
}

function extractHeadline(output: Record<string, unknown>): string | null {
  for (const k of ['summary', 'headline', 'conclusion', 'message', 'feedback', 'report', 'text']) {
    const v = output[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  for (const val of Object.values(output)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = extractHeadline(val as Record<string, unknown>);
      if (nested) return nested;
    }
  }
  return null;
}

interface EntitySchemaMeta {
  entityType: string;
  entityTitle?: string;
  statusKey: string;
  surfaces?: PresentationSurface[];
}

interface FieldSchemaHints {
  labelMap: Map<string, string>;
  formatMap: Map<string, FieldFormat>;
  unitMap: Map<string, string>;
  precisionMap: Map<string, number>;
  orderMap: Map<string, number>;
  importanceMap: Map<string, 'hero' | 'standard' | 'detail'>;
  visibilityMap: Map<string, 'business' | 'technical'>;
  surfacesMap: Map<string, PresentationSurface[]>;
  thresholdsMap: Map<string, FieldThresholdRule[]>;
  emptyLabelMap: Map<string, string>;
  badgesMap: Map<string, Record<string, { label: string; tone: FieldBadgeTone }>>;
  columnMap: Map<string, FieldColumnPresentation[]>;
  entityMetaMap: Map<string, EntitySchemaMeta>;
  sectionLabelMap: Map<string, string>;
}

function isTechnicalField(key: string, hints: FieldSchemaHints): boolean {
  const declared = hints.visibilityMap.get(key);
  if (declared === 'technical') return true;
  if (declared === 'business') return false;
  return DEFAULT_TECHNICAL_KEYS.has(key);
}

function isAllowedOnSurface(
  key: string,
  surface: PresentationSurface,
  hints: FieldSchemaHints,
  options?: { isNonEmptyTable?: boolean },
): boolean {
  if (surface === 'diagnostic') return true;
  const declared = hints.surfacesMap.get(key);
  if (declared && declared.length > 0) {
    return declared.includes(surface);
  }
  if (surface === 'compact') {
    // 紧凑态（子 Agent 过程）默认仅暴露非空明细表；普通标量必须显式在 schema.surfaces 中声明 'compact'
    return Boolean(options?.isNonEmptyTable);
  }
  return true;
}

/**
 * 从 jsonSchema.items.properties 提取通用列元数据（当未显式配置 presentation.columns 时作为 Schema 兜底）
 */
function extractColumnsFromJsonSchema(
  jsonSchema?: Record<string, unknown>,
): FieldColumnPresentation[] {
  if (!jsonSchema || typeof jsonSchema !== 'object') return [];
  const items = jsonSchema.items;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return [];
  const props = (items as Record<string, unknown>).properties;
  if (!props || typeof props !== 'object' || Array.isArray(props)) return [];

  const columns: FieldColumnPresentation[] = [];
  let idx = 0;
  for (const [propKey, rawSpec] of Object.entries(props as Record<string, unknown>)) {
    idx += 1;
    if (!rawSpec || typeof rawSpec !== 'object' || Array.isArray(rawSpec)) {
      columns.push({ key: propKey, label: propKey, order: idx });
      continue;
    }
    const spec = rawSpec as Record<string, unknown>;
    const label =
      (typeof spec.title === 'string' && spec.title.trim()) ||
      (typeof spec.description === 'string' && spec.description.trim()) ||
      propKey;
    const type = typeof spec.type === 'string' ? spec.type : undefined;
    const format: FieldFormat | undefined =
      type === 'number' || type === 'integer'
        ? 'number'
        : type === 'boolean'
          ? 'boolean'
          : undefined;
    columns.push({
      key: propKey,
      label,
      format,
      order: idx,
    });
  }
  return columns;
}

function collectObjectMembers(params: {
  prefixKey: string;
  sectionLabel: string;
  record: Record<string, unknown>;
  hints: FieldSchemaHints;
  surface: PresentationSurface;
  format?: FieldFormat;
  sections: BusinessSection[];
  tables: BusinessTableSection[];
  technicalFields: BusinessFieldItem[];
  rawValues: Map<string, unknown>;
  depth?: number;
}) {
  const {
    prefixKey,
    sectionLabel,
    record,
    hints,
    surface,
    format,
    sections,
    tables,
    technicalFields,
    rawValues,
    depth = 0,
  } = params;
  const fields: BusinessFieldItem[] = [];

  const entries = Object.entries(record).sort(([aKey], [bKey]) => {
    const aOrder = hints.orderMap.get(aKey) ?? Number.MAX_SAFE_INTEGER;
    const bOrder = hints.orderMap.get(bKey) ?? Number.MAX_SAFE_INTEGER;
    return aOrder - bOrder;
  });

  for (const [k, v] of entries) {
    if (v === null || v === undefined || NARRATIVE_KEYS.has(k)) continue;
    const fieldLabel = hints.labelMap.get(k) ?? hints.sectionLabelMap.get(k) ?? k;
    const fieldFormat = hints.formatMap.get(k) ?? format;
    const fieldUnit = hints.unitMap.get(k);
    const fieldPrecision = hints.precisionMap.get(k);
    const fieldBadges = hints.badgesMap.get(k);
    const importance = hints.importanceMap.get(k);
    const order = hints.orderMap.get(k);
    const fullKey = `${prefixKey}.${k}`;

    if (isTechnicalField(k, hints)) {
      technicalFields.push({
        key: fullKey,
        rawKey: k,
        label: fieldLabel,
        value: formatScalarValue(v, fieldFormat, {
          unit: fieldUnit,
          precision: fieldPrecision,
          badges: fieldBadges,
        }),
        order,
      });
      continue;
    }

    if (Array.isArray(v)) {
      if (v.length === 0) {
        if (surface === 'compact') {
          // 紧凑态（子 Agent 过程）不展示空数组占位，避免无增量信息的噪音
          continue;
        }
        if (!isAllowedOnSurface(k, surface, hints)) continue;
        const emptyLabel = hints.emptyLabelMap.get(k);
        if (emptyLabel) {
          rawValues.set(fullKey, 0);
          fields.push({
            key: fullKey,
            rawKey: k,
            label: fieldLabel,
            value: emptyLabel,
            importance: importance ?? 'standard',
            order,
          });
        }
        continue;
      }

      const isObjectRows = v.every(
        (item) => Boolean(item) && typeof item === 'object' && !Array.isArray(item),
      );
      if (!isAllowedOnSurface(k, surface, hints, { isNonEmptyTable: isObjectRows })) {
        continue;
      }

      collectArrayValue({
        key: fullKey,
        rawKey: k,
        label: fieldLabel,
        items: v,
        hints,
        format: fieldFormat,
        fields,
        tables,
      });
    } else if (typeof v === 'object') {
      if (depth < 3) {
        const nextSectionLabel = hints.sectionLabelMap.get(k) ?? fieldLabel;
        collectObjectMembers({
          prefixKey: fullKey,
          sectionLabel: nextSectionLabel,
          record: v as Record<string, unknown>,
          hints,
          surface,
          format,
          sections,
          tables,
          technicalFields,
          rawValues,
          depth: depth + 1,
        });
      } else if (isAllowedOnSurface(k, surface, hints)) {
        fields.push({
          key: fullKey,
          rawKey: k,
          label: fieldLabel,
          value: JSON.stringify(v),
          importance,
          order,
        });
      }
    } else {
      if (!isAllowedOnSurface(k, surface, hints)) continue;
      const formatted = formatScalarValue(v, fieldFormat, {
        unit: fieldUnit,
        precision: fieldPrecision,
        badges: fieldBadges,
      });
      rawValues.set(fullKey, v);
      fields.push({
        key: fullKey,
        rawKey: k,
        label: fieldLabel,
        value: formatted,
        importance,
        tone: evaluateThresholdTone(v, hints.thresholdsMap.get(k)),
        order,
      });
    }
  }

  if (fields.length > 0) {
    sections.push({ key: prefixKey, label: sectionLabel, fields });
  }
}

function collectArrayValue(params: {
  key: string;
  rawKey: string;
  label: string;
  items: unknown[];
  hints: FieldSchemaHints;
  format?: FieldFormat;
  fields: BusinessFieldItem[];
  tables: BusinessTableSection[];
}) {
  const { key, rawKey, label, items, hints, format, fields, tables } = params;
  if (items.length === 0) return;

  const objectRows = items.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  );

  if (objectRows.length === items.length) {
    const presentKeys = new Set<string>();
    for (const row of objectRows) {
      for (const k of Object.keys(row)) {
        presentKeys.add(k);
      }
    }

    const declaredColumns = hints.columnMap.get(rawKey) ?? [];
    const columnSpecByKey = new Map<string, FieldColumnPresentation>();
    for (const col of declaredColumns) {
      columnSpecByKey.set(col.key, col);
    }

    const orderedColumns: Array<{
      key: string;
      label: string;
      format?: FieldFormat;
      unit?: string;
      precision?: number;
      badges?: Record<string, { label: string; tone: FieldBadgeTone }>;
    }> = [];
    const usedKeys = new Set<string>();

    // 1. Schema-declared columns first, ordered by presentation.order
    const sortedDeclared = [...declaredColumns].sort(
      (a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER),
    );
    for (const spec of sortedDeclared) {
      if (spec.visibility === 'technical') {
        usedKeys.add(spec.key);
        continue;
      }
      if (!presentKeys.has(spec.key)) continue;
      usedKeys.add(spec.key);
      orderedColumns.push({
        key: spec.key,
        label: spec.label ?? hints.labelMap.get(spec.key) ?? spec.key,
        format: spec.format ?? hints.formatMap.get(spec.key) ?? format,
        unit: spec.unit ?? hints.unitMap.get(spec.key),
        precision: spec.precision ?? hints.precisionMap.get(spec.key),
        badges: spec.badges ?? hints.badgesMap.get(spec.key),
      });
    }

    // 2. Remaining non-technical keys in object rows
    for (const colKey of presentKeys) {
      if (usedKeys.has(colKey)) continue;
      if (isTechnicalField(colKey, hints)) continue;
      const spec = columnSpecByKey.get(colKey);
      orderedColumns.push({
        key: colKey,
        label: spec?.label ?? hints.labelMap.get(colKey) ?? colKey,
        format: spec?.format ?? hints.formatMap.get(colKey) ?? format,
        unit: spec?.unit ?? hints.unitMap.get(colKey),
        precision: spec?.precision ?? hints.precisionMap.get(colKey),
        badges: spec?.badges ?? hints.badgesMap.get(colKey),
      });
    }

    const rows = objectRows.map((row) => {
      const formatted: Record<string, string> = {};
      for (const col of orderedColumns) {
        formatted[col.key] = formatScalarValue(row[col.key], col.format, {
          unit: col.unit,
          precision: col.precision,
          badges: col.badges,
        });
      }
      return formatted;
    });

    if (orderedColumns.length > 0) {
      tables.push({
        key,
        rawKey,
        label,
        columns: orderedColumns.map((c) => ({ key: c.key, label: c.label })),
        rows,
      });
    }
    return;
  }

  fields.push({
    key,
    rawKey,
    label,
    value: items.map((item) => formatScalarValue(item, format)).join('、'),
  });
}

function resolveArtifacts(
  artifacts: ArtifactRefDto[],
  dsl?: WorkflowDSL | null,
): { primaryArtifact?: ArtifactRefDto; secondaryArtifacts: ArtifactRefDto[] } {
  if (artifacts.length === 0) {
    return { primaryArtifact: undefined, secondaryArtifacts: [] };
  }

  const endNode = dsl?.nodes.find((n) => n.type === 'end');
  const deliverExprs = endNode?.type === 'end' ? endNode.config.deliverArtifacts : [];
  const primaryOutputDef = dsl?.outputs.find((o) => o.type === 'artifact_ref');

  let primary: ArtifactRefDto | undefined;
  if (primaryOutputDef) {
    const hint = primaryOutputDef.presentation?.label ?? primaryOutputDef.key;
    primary = artifacts.find((a) => a.name.includes(hint) || a.artifactId === hint);
  }
  if (!primary && deliverExprs.length > 0) {
    for (const expr of deliverExprs) {
      if (expr.kind === 'ref' && expr.sourceId) {
        const matched = [...artifacts].reverse().find((a) => a.nodeId === expr.sourceId);
        if (matched) {
          primary = matched;
          break;
        }
      }
    }
  }
  if (!primary) {
    primary = artifacts[artifacts.length - 1];
  }

  return {
    primaryArtifact: primary,
    secondaryArtifacts: primary ? artifacts.filter((a) => a.artifactId !== primary.artifactId) : [],
  };
}

/**
 * 通用业务对象提取器：
 * 严格基于 DSL presentation.entityType / entityTitle / entityStatusKey 扫描任意深度的业务对象，
 * 不再写死 approvalId / approvalOrderId。
 */
function extractBusinessEntities(
  output: Record<string, unknown> | null | undefined,
  hints: FieldSchemaHints,
  surface: PresentationSurface,
): BusinessEntityItem[] {
  if (!output || hints.entityMetaMap.size === 0) return [];
  const entities: BusinessEntityItem[] = [];
  const seenIds = new Set<string>();

  const scanRecord = (record: Record<string, unknown>, depth: number) => {
    for (const [key, val] of Object.entries(record)) {
      if (typeof val === 'string' && val.trim()) {
        const meta = hints.entityMetaMap.get(key);
        if (meta) {
          if (surface !== 'diagnostic') {
            if (meta.surfaces && meta.surfaces.length > 0) {
              if (!meta.surfaces.includes(surface)) continue;
            } else if (surface === 'compact') {
              continue;
            }
          }
          const entityId = val.trim();
          const dedupeKey = `${meta.entityType}:${entityId}`;
          if (seenIds.has(dedupeKey)) continue;
          seenIds.add(dedupeKey);

          const rawStatus =
            typeof record[meta.statusKey] === 'string' && String(record[meta.statusKey]).trim()
              ? String(record[meta.statusKey]).trim()
              : undefined;
          const statusBadges = hints.badgesMap.get(meta.statusKey);
          let statusLabel = '';
          let statusTone: FieldBadgeTone = 'info';

          if (rawStatus) {
            const matchedBadge =
              statusBadges?.[rawStatus] ?? statusBadges?.[rawStatus.toLowerCase()];
            if (matchedBadge) {
              statusLabel = matchedBadge.label;
              statusTone = matchedBadge.tone;
            } else {
              const resolved = resolveEntityStatusMeta(rawStatus);
              statusLabel = resolved.label;
              statusTone = resolved.tone;
            }
          }

          entities.push({
            entityType: meta.entityType,
            entityId,
            title: meta.entityTitle ?? hints.labelMap.get(key) ?? key,
            status: statusLabel,
            tone: statusTone,
            fieldKey: key,
            statusKey: rawStatus ? meta.statusKey : undefined,
          });
        }
      } else if (val && typeof val === 'object' && !Array.isArray(val) && depth < 3) {
        scanRecord(val as Record<string, unknown>, depth + 1);
      }
    }
  };

  scanRecord(output, 0);
  return entities;
}

/**
 * 统一业务结果呈现模型（纯 Schema 驱动、零特定流程硬编码）：
 * - 遵守 DSL presentation（importance / visibility / surfaces / thresholds / emptyLabel / entityType / columns / unit / precision / order）与 jsonSchema 兜底
 * - 技术字段严格隔离到 technicalFields，仅在开发者 Inspector 展示
 * - 支持 reading / compact / diagnostic 三态展示面
 */
export function buildBusinessPresentation(
  output?: Record<string, unknown> | null,
  dsl?: WorkflowDSL | null,
  artifacts: ArtifactRefDto[] = [],
  outputSchema?: VariableDef[],
  surface: PresentationSurface = 'reading',
): BusinessPresentation {
  const headline = output ? extractHeadline(output) : null;
  const sections: BusinessSection[] = [];
  const tables: BusinessTableSection[] = [];
  const technicalFields: BusinessFieldItem[] = [];
  const rawValues = new Map<string, unknown>();

  const hints: FieldSchemaHints = {
    labelMap: new Map(),
    formatMap: new Map(),
    unitMap: new Map(),
    precisionMap: new Map(),
    orderMap: new Map(),
    importanceMap: new Map(),
    visibilityMap: new Map(),
    surfacesMap: new Map(),
    thresholdsMap: new Map(),
    emptyLabelMap: new Map(),
    badgesMap: new Map(),
    columnMap: new Map(),
    entityMetaMap: new Map(),
    sectionLabelMap: new Map(),
  };

  const applySchemaDef = (field: VariableDef) => {
    const label = field.presentation?.label ?? field.description;
    if (label) hints.labelMap.set(field.key, label);
    if (field.presentation?.format) hints.formatMap.set(field.key, field.presentation.format);
    if (field.presentation?.unit) hints.unitMap.set(field.key, field.presentation.unit);
    if (typeof field.presentation?.precision === 'number') {
      hints.precisionMap.set(field.key, field.presentation.precision);
    }
    if (typeof field.presentation?.order === 'number') {
      hints.orderMap.set(field.key, field.presentation.order);
    }
    if (field.presentation?.importance) {
      hints.importanceMap.set(field.key, field.presentation.importance);
    }
    if (field.presentation?.visibility) {
      hints.visibilityMap.set(field.key, field.presentation.visibility);
    }
    if (field.presentation?.surfaces && field.presentation.surfaces.length > 0) {
      hints.surfacesMap.set(field.key, field.presentation.surfaces);
    }
    if (field.presentation?.thresholds && field.presentation.thresholds.length > 0) {
      hints.thresholdsMap.set(field.key, field.presentation.thresholds);
    }
    if (field.presentation?.emptyLabel) {
      hints.emptyLabelMap.set(field.key, field.presentation.emptyLabel);
    }
    if (field.presentation?.badges) {
      hints.badgesMap.set(field.key, field.presentation.badges);
    }
    if (field.presentation?.entityType) {
      hints.entityMetaMap.set(field.key, {
        entityType: field.presentation.entityType,
        entityTitle: field.presentation.entityTitle,
        statusKey: field.presentation.entityStatusKey ?? 'status',
        surfaces: field.presentation.surfaces,
      });
    }

    // Explicit presentation.columns take precedence; fallback to jsonSchema.items.properties
    if (field.presentation?.columns && field.presentation.columns.length > 0) {
      hints.columnMap.set(field.key, field.presentation.columns);
    } else if (field.jsonSchema) {
      const inferredCols = extractColumnsFromJsonSchema(field.jsonSchema);
      if (inferredCols.length > 0 && !hints.columnMap.has(field.key)) {
        hints.columnMap.set(field.key, inferredCols);
      }
    }

    // Nested object presentation.fields
    if (field.presentation?.fields && field.presentation.fields.length > 0) {
      for (const sub of field.presentation.fields) {
        if (sub.label) hints.labelMap.set(sub.key, sub.label);
        if (sub.format) hints.formatMap.set(sub.key, sub.format);
        if (sub.unit) hints.unitMap.set(sub.key, sub.unit);
        if (typeof sub.precision === 'number') hints.precisionMap.set(sub.key, sub.precision);
        if (typeof sub.order === 'number') hints.orderMap.set(sub.key, sub.order);
        if (sub.importance) hints.importanceMap.set(sub.key, sub.importance);
        if (sub.visibility) hints.visibilityMap.set(sub.key, sub.visibility);
        if (sub.surfaces && sub.surfaces.length > 0) hints.surfacesMap.set(sub.key, sub.surfaces);
        if (sub.thresholds && sub.thresholds.length > 0) {
          hints.thresholdsMap.set(sub.key, sub.thresholds);
        }
        if (sub.badges) hints.badgesMap.set(sub.key, sub.badges);
      }
    }
  };

  // 从 DSL 节点与结束节点输出绑定自动推导分组标签（零硬编码字典）
  const nodeLabelById = new Map<string, string>();
  for (const node of dsl?.nodes ?? []) {
    nodeLabelById.set(node.id, node.label);
    if (node.type === 'agent' || node.type === 'supervisor') {
      for (const field of node.config.outputSchema ?? []) {
        applySchemaDef(field);
      }
    }
    if (node.type === 'end') {
      for (const outExpr of node.config.outputs ?? []) {
        if (outExpr.value.kind === 'ref' && outExpr.value.sourceId) {
          const sourceLabel = nodeLabelById.get(outExpr.value.sourceId);
          if (sourceLabel) hints.sectionLabelMap.set(outExpr.key, sourceLabel);
        }
      }
    }
  }
  for (const def of dsl?.outputs ?? []) {
    applySchemaDef(def);
    if (def.presentation?.label) {
      hints.sectionLabelMap.set(def.key, def.presentation.label);
    }
  }
  // 当前节点显式声明的输出 schema 优先于全局字段标签
  for (const field of outputSchema ?? []) {
    applySchemaDef(field);
  }

  if (output) {
    const outputDefs = dsl?.outputs ?? [];
    if (outputDefs.length > 0 && surface !== 'compact') {
      const topFields: BusinessFieldItem[] = [];
      for (const def of outputDefs) {
        const val = output[def.key];
        if (val === undefined || val === null) continue;
        if (isTechnicalField(def.key, hints)) {
          technicalFields.push({
            key: def.key,
            rawKey: def.key,
            label: def.presentation?.label ?? def.key,
            value: formatScalarValue(val, def.presentation?.format, {
              unit: def.presentation?.unit,
              precision: def.presentation?.precision,
              badges: def.presentation?.badges,
            }),
          });
          continue;
        }
        const sectionLabel = def.presentation?.label ?? hints.sectionLabelMap.get(def.key) ?? def.key;
        const format = def.presentation?.format ?? hints.formatMap.get(def.key);

        if (Array.isArray(val)) {
          if (val.length === 0) {
            const emptyLabel = hints.emptyLabelMap.get(def.key);
            if (emptyLabel && isAllowedOnSurface(def.key, surface, hints)) {
              topFields.push({
                key: def.key,
                rawKey: def.key,
                label: sectionLabel,
                value: emptyLabel,
                importance: def.presentation?.importance ?? 'standard',
                order: def.presentation?.order,
              });
            }
          } else if (isAllowedOnSurface(def.key, surface, hints, { isNonEmptyTable: true })) {
            collectArrayValue({
              key: def.key,
              rawKey: def.key,
              label: sectionLabel,
              items: val,
              hints,
              format,
              fields: topFields,
              tables,
            });
          }
        } else if (typeof val === 'object') {
          collectObjectMembers({
            prefixKey: def.key,
            sectionLabel,
            record: val as Record<string, unknown>,
            hints,
            surface,
            format,
            sections,
            tables,
            technicalFields,
            rawValues,
          });
        } else if (isAllowedOnSurface(def.key, surface, hints)) {
          const formatted = formatScalarValue(val, format, {
            unit: def.presentation?.unit,
            precision: def.presentation?.precision,
            badges: def.presentation?.badges,
          });
          rawValues.set(def.key, val);
          topFields.push({
            key: def.key,
            rawKey: def.key,
            label: sectionLabel,
            value: formatted,
            importance: def.presentation?.importance,
            tone: evaluateThresholdTone(val, hints.thresholdsMap.get(def.key)),
            order: def.presentation?.order,
          });
        }
      }
      if (topFields.length > 0) {
        sections.unshift({ key: 'outputs_summary', label: '核心业务指标', fields: topFields });
      }
    }

    if (sections.length === 0 && tables.length === 0) {
      collectObjectMembers({
        prefixKey: 'summary',
        sectionLabel: '业务结果',
        record: output,
        hints,
        surface,
        sections,
        tables,
        technicalFields,
        rawValues,
      });
    }
  }

  const entities = extractBusinessEntities(output, hints, surface);
  const allFields = sections.flatMap((s) => s.fields);

  // 紧凑态（子 Agent 过程）不渲染大字号 Hero 指标，避免喧宾夺主
  const explicitHero =
    surface === 'compact'
      ? []
      : allFields
          .filter((f) => f.importance === 'hero')
          .sort(
            (a, b) =>
              (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER),
          )
          .slice(0, 3);

  const heroMetrics: BusinessFieldItem[] =
    surface === 'compact'
      ? []
      : explicitHero.length > 0
        ? explicitHero
        : allFields
            .filter((f) => {
              const rawKey = f.rawKey ?? f.key;
              if (f.importance === 'detail') return false;
              if (hints.entityMetaMap.has(rawKey) || hints.badgesMap.has(rawKey)) return false;
              const raw = rawValues.get(f.key);
              return typeof raw === 'number';
            })
            .slice(0, 2);

  const heroKeySet = new Set(heroMetrics.map((f) => f.key));
  const entitySkipRawKeys = new Set<string>();
  for (const entity of entities) {
    entitySkipRawKeys.add(entity.fieldKey);
    if (entity.statusKey) entitySkipRawKeys.add(entity.statusKey);
  }

  const rawBadges = deriveBusinessBadges(output, dsl, outputSchema, surface);
  const badges = rawBadges.filter((b) => !entitySkipRawKeys.has(b.key));
  const badgeKeySet = new Set(badges.map((b) => b.key));

  const seenStandardLabels = new Set<string>();
  const standardFields: BusinessFieldItem[] = [];

  for (const field of allFields) {
    if (heroKeySet.has(field.key)) continue;
    if (field.importance === 'detail' && surface !== 'diagnostic') continue;
    if (field.rawKey && entitySkipRawKeys.has(field.rawKey)) continue;
    if (field.rawKey && badgeKeySet.has(field.rawKey) && surface !== 'diagnostic') continue;
    if (seenStandardLabels.has(field.label)) continue;
    seenStandardLabels.add(field.label);
    standardFields.push(field);
  }

  standardFields.sort(
    (a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER),
  );

  const { primaryArtifact, secondaryArtifacts } = resolveArtifacts(artifacts, dsl);

  return {
    headline,
    heroMetrics,
    standardFields,
    technicalFields,
    entities,
    sections,
    tables,
    badges,
    primaryArtifact,
    secondaryArtifacts,
  };
}

function deriveBusinessBadges(
  output: Record<string, unknown> | null | undefined,
  dsl?: WorkflowDSL | null,
  outputSchema?: VariableDef[],
  surface: PresentationSurface = 'reading',
): BusinessBadge[] {
  if (!output) return [];
  const badges: BusinessBadge[] = [];
  const seen = new Set<string>();

  const collectFromDefs = (defs: VariableDef[], record: Record<string, unknown>) => {
    for (const def of defs) {
      const badgeMap = def.presentation?.badges;
      if (!badgeMap || seen.has(def.key)) continue;
      if (surface !== 'diagnostic') {
        const surfaces = def.presentation?.surfaces;
        if (surfaces && surfaces.length > 0 && !surfaces.includes(surface)) {
          continue;
        }
      }
      const raw = record[def.key];
      if (raw === undefined || raw === null) continue;
      const key = String(raw).trim();
      const cfg = badgeMap[key] ?? badgeMap[key.toLowerCase()];
      if (!cfg) continue;
      seen.add(def.key);
      badges.push({
        key: def.key,
        label: def.presentation?.label ?? def.description ?? def.key,
        value: cfg.label,
        tone: cfg.tone,
      });
    }
  };

  if (outputSchema && outputSchema.length > 0) {
    collectFromDefs(outputSchema, output);
  } else if (dsl) {
    const nestedRecords: Record<string, unknown>[] = [output];
    for (const val of Object.values(output)) {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        nestedRecords.push(val as Record<string, unknown>);
      }
    }
    for (const node of dsl.nodes) {
      if (node.type === 'agent' || node.type === 'supervisor') {
        const defs = node.config.outputSchema ?? [];
        if (defs.length === 0) continue;
        for (const rec of nestedRecords) {
          collectFromDefs(defs, rec);
        }
      }
    }
  }

  return badges;
}

export interface ExecutionPresentation {
  output: Record<string, unknown> | null;
  presentation: BusinessPresentation;
  /** 可读自然语言正文；原始 JSON 不进入正文 */
  narrative: string | null;
  /** 原始结构化文本，仅用于开发者详情 */
  rawStructuredText: string | null;
  structuredInProgress: boolean;
}

function parseStructuredObjectCandidate(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function parseStructuredObjectFromText(
  text?: string | null,
): Record<string, unknown> | null {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  const direct = parseStructuredObjectCandidate(trimmed);
  if (direct) return direct;
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1] ? parseStructuredObjectCandidate(fenced[1].trim()) : null;
}

export function isStructuredText(text?: string | null): boolean {
  const trimmed = text?.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('{') || trimmed.startsWith('[') || /^```(?:json)?\s*(?:\[|{)/i.test(trimmed)
  );
}

/**
 * 确定性正文/摘要职责划分（不做复杂 NLP 语义去重）：
 * - narrative（流式/正文）存在时，始终展示 narrative；
 * - headline（结构化 summary）仅在无有效 narrative 时作为兜底。
 */
export function shouldRenderNarrative(
  narrative?: string | null,
  _headline?: string | null,
): boolean {
  return Boolean(narrative?.trim());
}

export function shouldRenderHeadline(narrative?: string | null, headline?: string | null): boolean {
  if (!headline?.trim()) return false;
  return !narrative?.trim();
}

export function buildExecutionPresentation(params: {
  output?: Record<string, unknown> | null;
  streamingText?: string | null;
  dsl?: WorkflowDSL | null;
  artifacts?: ArtifactRefDto[];
  outputSchema?: VariableDef[];
  surface?: PresentationSurface;
}): ExecutionPresentation {
  const {
    output: declaredOutput,
    streamingText,
    dsl,
    artifacts = [],
    outputSchema,
    surface = 'reading',
  } = params;
  const trimmed = streamingText?.trim() ?? '';
  const hasDeclaredOutput = Boolean(declaredOutput && Object.keys(declaredOutput).length > 0);
  const parsedFromText = hasDeclaredOutput ? null : parseStructuredObjectFromText(trimmed);
  const structuredText = isStructuredText(trimmed);
  const resolvedOutput = hasDeclaredOutput ? declaredOutput! : parsedFromText;
  const presentation = buildBusinessPresentation(
    resolvedOutput ?? null,
    dsl,
    artifacts,
    outputSchema,
    surface,
  );
  return {
    output: resolvedOutput ?? null,
    presentation,
    narrative: trimmed && !structuredText && !parsedFromText ? trimmed : null,
    rawStructuredText: structuredText && trimmed ? trimmed : null,
    structuredInProgress: !resolvedOutput && structuredText && Boolean(trimmed),
  };
}

export function formatBusinessPresentationAsMarkdown(presentation: BusinessPresentation): string {
  const blocks: string[] = [];

  if (presentation.headline) {
    blocks.push(presentation.headline);
  }

  for (const sec of presentation.sections) {
    const lines = sec.fields.map((f) => `- **${f.label}**: ${f.value}`);
    blocks.push(`### ${sec.label}\n${lines.join('\n')}`);
  }

  for (const tbl of presentation.tables) {
    const header = `| ${tbl.columns.map((c) => c.label).join(' | ')} |`;
    const sep = `| ${tbl.columns.map(() => '---').join(' | ')} |`;
    const rows = tbl.rows.map(
      (r) => `| ${tbl.columns.map((c) => (r[c.key] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`,
    );
    blocks.push(`### ${tbl.label}\n${[header, sep, ...rows].join('\n')}`);
  }

  const allArtifacts = [
    ...(presentation.primaryArtifact ? [presentation.primaryArtifact] : []),
    ...presentation.secondaryArtifacts,
  ];
  if (allArtifacts.length > 0) {
    blocks.push(`交付产物: ${allArtifacts.map((a) => a.name).join('、')}`);
  }

  return blocks.join('\n\n').trim();
}
