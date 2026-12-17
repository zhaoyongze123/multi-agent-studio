import type { ArtifactRefDto } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';

export interface BusinessFieldItem {
  key: string;
  label: string;
  value: string;
}

export interface BusinessSection {
  key: string;
  label: string;
  fields: BusinessFieldItem[];
}

export interface BusinessTableSection {
  key: string;
  label: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string>>;
}

export interface BusinessPresentation {
  headline: string | null;
  sections: BusinessSection[];
  tables: BusinessTableSection[];
  primaryArtifact?: ArtifactRefDto;
  secondaryArtifacts: ArtifactRefDto[];
}

const TECHNICAL_KEYS = new Set([
  'summary',
  'message',
  'feedback',
  'conclusion',
  'headline',
  'report',
  'text',
  'content',
  'model',
  'finishReason',
  'llmModel',
]);

export function formatScalarValue(
  value: unknown,
  format?: 'plain' | 'percent' | 'currency' | 'number' | 'boolean',
): string {
  if (typeof value === 'boolean') {
    return value ? '是 / 通过' : '否';
  }
  if (typeof value === 'number') {
    if (format === 'percent') {
      return `${(value * 100).toFixed(2).replace(/\.00$/, '')}%`;
    }
    if (format === 'currency') {
      return `¥${value.toLocaleString()}`;
    }
    return String(value);
  }
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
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

function collectObjectMembers(params: {
  prefixKey: string;
  sectionLabel: string;
  record: Record<string, unknown>;
  nodeLabelMap: Map<string, string>;
  format?: 'plain' | 'percent' | 'currency' | 'number' | 'boolean';
  sections: BusinessSection[];
  tables: BusinessTableSection[];
  depth?: number;
}) {
  const { prefixKey, sectionLabel, record, nodeLabelMap, format, sections, tables, depth = 0 } = params;
  const fields: BusinessFieldItem[] = [];

  for (const [k, v] of Object.entries(record)) {
    if (v === null || v === undefined || TECHNICAL_KEYS.has(k)) continue;
    const fieldLabel = nodeLabelMap.get(k) ?? k;
    const fullKey = `${prefixKey}.${k}`;

    if (Array.isArray(v)) {
      collectArrayValue({
        key: fullKey,
        label: `${sectionLabel} · ${fieldLabel}`,
        items: v,
        nodeLabelMap,
        format,
        fields,
        tables,
      });
    } else if (typeof v === 'object') {
      if (depth < 3) {
        collectObjectMembers({
          prefixKey: fullKey,
          sectionLabel: `${sectionLabel} · ${fieldLabel}`,
          record: v as Record<string, unknown>,
          nodeLabelMap,
          format,
          sections,
          tables,
          depth: depth + 1,
        });
      } else {
        fields.push({
          key: fullKey,
          label: fieldLabel,
          value: JSON.stringify(v),
        });
      }
    } else {
      fields.push({
        key: fullKey,
        label: fieldLabel,
        value: formatScalarValue(v, format),
      });
    }
  }

  if (fields.length > 0) {
    sections.push({ key: prefixKey, label: sectionLabel, fields });
  }
}

function collectArrayValue(params: {
  key: string;
  label: string;
  items: unknown[];
  nodeLabelMap: Map<string, string>;
  format?: 'plain' | 'percent' | 'currency' | 'number' | 'boolean';
  fields: BusinessFieldItem[];
  tables: BusinessTableSection[];
}) {
  const { key, label, items, nodeLabelMap, format, fields, tables } = params;
  if (items.length === 0) return;

  const objectRows = items.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  );

  if (objectRows.length === items.length) {
    const colKeySet = new Set<string>();
    for (const row of objectRows) {
      for (const k of Object.keys(row)) {
        colKeySet.add(k);
      }
    }
    const columns = Array.from(colKeySet).map((colKey) => ({
      key: colKey,
      label: nodeLabelMap.get(colKey) ?? colKey,
    }));
    const rows = objectRows.map((row) => {
      const formatted: Record<string, string> = {};
      for (const col of columns) {
        formatted[col.key] = formatScalarValue(row[col.key], format);
      }
      return formatted;
    });
    if (columns.length > 0) {
      tables.push({ key, label, columns, rows });
    }
    return;
  }

  fields.push({
    key,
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
  const primaryOutputDef = dsl?.outputs.find(
    (o) => o.type === 'artifact_ref',
  );

  let primary: ArtifactRefDto | undefined;
  if (primaryOutputDef) {
    const hint = primaryOutputDef.presentation?.label ?? primaryOutputDef.key;
    primary = artifacts.find((a) => a.name.includes(hint) || a.artifactId === hint);
  }
  if (!primary && deliverExprs.length > 0) {
    for (const expr of deliverExprs) {
      if (expr.kind === 'ref' && expr.sourceId) {
        const matched = [...artifacts]
          .reverse()
          .find((a) => a.nodeId === expr.sourceId);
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
    secondaryArtifacts: primary
      ? artifacts.filter((a) => a.artifactId !== primary.artifactId)
      : [],
  };
}

/**
 * 统一业务结果呈现模型：
 * - 同时驱动 BusinessResultCard 渲染与 ActionBar 复制文本，确保“所见即所复制”
 * - 完整保留所有标量字段、嵌套子对象与数组表格，不做 6 字段截断
 */
export function buildBusinessPresentation(
  output?: Record<string, unknown> | null,
  dsl?: WorkflowDSL | null,
  artifacts: ArtifactRefDto[] = [],
): BusinessPresentation {
  const headline = output ? extractHeadline(output) : null;
  const sections: BusinessSection[] = [];
  const tables: BusinessTableSection[] = [];

  const nodeLabelMap = new Map<string, string>();
  for (const node of dsl?.nodes ?? []) {
    if (node.type === 'agent' || node.type === 'supervisor') {
      for (const field of node.config.outputSchema ?? []) {
        if (field.description) {
          nodeLabelMap.set(field.key, field.description);
        }
      }
    }
  }

  if (output) {
    const outputDefs = dsl?.outputs ?? [];
    if (outputDefs.length > 0) {
      const topFields: BusinessFieldItem[] = [];
      for (const def of outputDefs) {
        const val = output[def.key];
        if (val === undefined || val === null) continue;
        const sectionLabel = def.presentation?.label ?? def.key;
        const format = def.presentation?.format;

        if (Array.isArray(val)) {
          collectArrayValue({
            key: def.key,
            label: sectionLabel,
            items: val,
            nodeLabelMap,
            format,
            fields: topFields,
            tables,
          });
        } else if (typeof val === 'object') {
          collectObjectMembers({
            prefixKey: def.key,
            sectionLabel,
            record: val as Record<string, unknown>,
            nodeLabelMap,
            format,
            sections,
            tables,
          });
        } else {
          topFields.push({
            key: def.key,
            label: sectionLabel,
            value: formatScalarValue(val, format),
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
        nodeLabelMap,
        sections,
        tables,
      });
    }
  }

  const { primaryArtifact, secondaryArtifacts } = resolveArtifacts(artifacts, dsl);

  return {
    headline,
    sections,
    tables,
    primaryArtifact,
    secondaryArtifacts,
  };
}

export function formatBusinessPresentationAsMarkdown(
  presentation: BusinessPresentation,
): string {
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
