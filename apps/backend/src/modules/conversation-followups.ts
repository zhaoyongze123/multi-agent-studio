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
  runStatus?: string | null;
  workflowName?: string | null;
  runInput?: Record<string, unknown> | null;
  citations?: ConversationCitationPartDto[];
}

function stripMarkdown(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, ' ')
    .replace(/\(?\brunId\s*[:=]\s*[A-Za-z0-9_-]+\)?/gi, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/-{2,}/g, ' ')
    .replace(/[*_~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeTopic(raw: string): string {
  return raw
    .replace(/^(?:[一二三四五六七八九十百]+[、.．]|(?:\d+\.)+\d*|\d+[、.)）])\s*/, '')
    .replace(/[（(][^）)]*$/, '')
    .replace(/[-_/:：…]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatQuotedLabel(prefix: string, topic: string, maxTotal = MAX_FOLLOWUP_LABEL_CHARS): string {
  const clean = sanitizeTopic(topic);
  if (!clean) return '';
  // 预留 `「」` 两个字符，避免截断后出现残缺括号或半截文件名
  const budget = Math.max(4, maxTotal - prefix.length - 2);
  let inner = clean;
  if (inner.length > budget) {
    inner = inner.slice(0, budget).replace(/[（([【\-_/:：\s]+$/, '');
  }
  if (inner.length < 2) return '';
  return `${prefix}「${inner}」`;
}

function extractHeadings(answerText: string): string[] {
  const headings: string[] = [];
  for (const match of answerText.matchAll(/^#{1,4}\s+(.+?)\s*$/gm)) {
    const cleaned = sanitizeTopic(stripMarkdown(match[1] ?? ''));
    if (cleaned.length >= 3 && cleaned.length <= 40 && !headings.includes(cleaned)) {
      headings.push(cleaned);
    }
  }
  return headings;
}

/** 从最终回答中提取核心语义句，用于构造上下文相关的语义追问。 */
export function extractAnswerSnippet(answerText: string, maxChars = 36): string {
  const plain = stripMarkdown(answerText);
  if (!plain) return '';
  const sentences = plain
    .split(/[。！？!?\n；;]/)
    .map((s) => sanitizeTopic(s))
    .filter((s) => s.length >= 6 && !/^[\s\-:|_]+$/.test(s));
  const candidate =
    sentences.find((s) => /(结论|差异|异常|建议|完成|结果|核验|发现|合计|总计)/.test(s)) ??
    sentences[0] ??
    sanitizeTopic(plain);
  return candidate.length > maxChars ? sanitizeTopic(candidate.slice(0, maxChars)) : candidate;
}

function clip(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

/** 判断回答是否属于拒绝/能力不足/错误提示，避免据此生成机械式推荐追问。 */
export function isRefusalOrErrorAnswer(answerText: string): boolean {
  const plain = stripMarkdown(answerText);
  if (!plain || plain.length < 4) return true;
  if (/^(?:抱歉|对不起|很抱歉)/.test(plain)) return true;
  return /(看不到.*(?:图片|画面|内容)|无法直接(?:读取|识别|查看|解析)|不支持视觉|没有可提取的文字|二进制文件信息|读取失败|请求失败|暂不支持)/.test(
    plain,
  );
}

/**
 * 基于最终回答语义结构、真实执行状态与服务端引用生成推荐追问（最多 3 条）：
 * - 不硬编码特定业务字段；
 * - 错误/拒绝/能力不足类回答不生成机械式追问；
 * - 正常完成的任务不默认推荐「重新执行任务」（仅失败或取消状态才提供经确认的重试推荐）；
 * - 不调用模型、不启动工作流；引用全部来自服务端真实来源。
 */
export function buildSuggestedFollowups(input: BuildSuggestedFollowupsInput): SuggestedFollowup[] {
  const citations = input.citations ?? [];
  const headings = extractHeadings(input.answerText);
  const snippet = extractAnswerSnippet(input.answerText);
  const runId = input.runId?.trim() || null;
  const workflowTitle = input.workflowName?.trim() || '当前协作流程';
  const runStatus = input.runStatus?.trim().toLowerCase() ?? null;

  if (
    !runId &&
    citations.length === 0 &&
    isRefusalOrErrorAnswer(input.answerText)
  ) {
    return [];
  }

  const runRef: ContextReference | null = runId
    ? {
        kind: 'run',
        sourceId: runId,
        runId,
        label: workflowTitle,
      }
    : null;

  const artifactCitation = citations.find(
    (c) => c.refType === 'artifact' && Boolean(c.artifactId),
  );
  const artifactRef = artifactCitation ? citationToContextReference(artifactCitation) : null;
  const executionCitation = citations.find((c) => c.refType === 'execution');
  const executionRef = executionCitation ? citationToContextReference(executionCitation) : null;
  const entityCitation = citations.find((c) => c.refType === 'entity');
  const entityRef = entityCitation ? citationToContextReference(entityCitation) : null;

  const raw: SuggestedFollowup[] = [];

  if (runId && (runStatus === 'failed' || runStatus === 'cancelled' || runStatus === 'cancel_failed')) {
    raw.push({
      id: `${input.messageId}_1`,
      label: '排查失败原因',
      prompt: clip(
        executionCitation
          ? `请说明「${executionCitation.nodeLabel ?? executionCitation.label}」节点异常或中断的具体原因。`
          : `请分析「${workflowTitle}」未能顺利完成的具体原因及影响。`,
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'explain',
      ...(executionRef || runRef ? { references: [executionRef ?? runRef!] } : {}),
    });

    if (artifactRef && artifactCitation) {
      raw.push({
        id: `${input.messageId}_2`,
        label: '核对已生成产物',
        prompt: clip(
          `请查看「${artifactCitation.label}」中已记录的数据与中间状态。`,
          MAX_FOLLOWUP_PROMPT_CHARS,
        ),
        intent: 'explain',
        references: [artifactRef],
      });
    } else {
      raw.push({
        id: `${input.messageId}_2`,
        label: '查看执行详情',
        prompt: '请列出各节点已完成的步骤与待处理问题。',
        intent: 'explain',
        ...(runRef ? { references: [runRef] } : {}),
      });
    }

    raw.push({
      id: `${input.messageId}_3`,
      label: '重试当前流程',
      prompt: clip(
        `请基于原参数重新发起「${workflowTitle}」执行。`,
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'execute',
      ...(runRef ? { references: [runRef] } : {}),
    });
  } else if (runId && runStatus === 'waiting_human') {
    raw.push({
      id: `${input.messageId}_1`,
      label: '查看审批依据',
      prompt: '请说明本次待人工确认节点需要重点核对的依据与风险点。',
      intent: 'explain',
      ...(executionRef || runRef ? { references: [executionRef ?? runRef!] } : {}),
    });
    raw.push({
      id: `${input.messageId}_2`,
      label: artifactRef ? '核对支撑文件' : '梳理处理选项',
      prompt:
        artifactRef && artifactCitation
          ? clip(
              `请对照「${artifactCitation.label}」中的关键数据辅助本次确认决策。`,
              MAX_FOLLOWUP_PROMPT_CHARS,
            )
          : '请对比通过与驳回两种处理方式对后续流程的影响。',
      intent: 'explain',
      ...(artifactRef ? { references: [artifactRef] } : runRef ? { references: [runRef] } : {}),
    });
    raw.push({
      id: `${input.messageId}_3`,
      label: '提炼决策要点',
      prompt: '请用三条以内的要点总结本次待决策的关键信息。',
      intent: 'summarize',
    });
  } else {
    const primaryTopic = headings[0] ?? snippet;
    const secondaryTopic = headings[1];
    const primaryLabel = primaryTopic ? formatQuotedLabel('深入', primaryTopic) : '';

    // 1. 深入解释核心发现或章节
    raw.push({
      id: `${input.messageId}_1`,
      label: primaryLabel || '了解判断依据',
      prompt: clip(
        primaryLabel
          ? `请针对「${primaryTopic}」进一步展开说明其中的关键数据与推导逻辑。`
          : '请补充说明本次结论背后的关键依据与细节。',
        MAX_FOLLOWUP_PROMPT_CHARS,
      ),
      intent: 'explain',
      ...(executionRef || runRef ? { references: [executionRef ?? runRef!] } : {}),
    });

    // 2. 结合真实产物 / 实体 / 章节交叉追问
    if (artifactRef && artifactCitation) {
      const artLabel = formatQuotedLabel('核对', artifactCitation.label);
      raw.push({
        id: `${input.messageId}_2`,
        label: artLabel || '核对生成产物',
        prompt: clip(
          `请梳理「${artifactCitation.label}」中的核心指标与需要注意的细节。`,
          MAX_FOLLOWUP_PROMPT_CHARS,
        ),
        intent: 'explain',
        references: [artifactRef],
      });
    } else if (entityRef && entityCitation) {
      const entLabel = formatQuotedLabel('查看', entityCitation.label);
      raw.push({
        id: `${input.messageId}_2`,
        label: entLabel || '查看业务对象',
        prompt: clip(
          `请进一步解释「${entityCitation.label}」的相关字段与状态说明。`,
          MAX_FOLLOWUP_PROMPT_CHARS,
        ),
        intent: 'explain',
        references: [entityRef],
      });
    } else if (secondaryTopic) {
      const secLabel = formatQuotedLabel('展开', secondaryTopic);
      if (secLabel) {
        raw.push({
          id: `${input.messageId}_2`,
          label: secLabel,
          prompt: clip(
            `请结合上下文详细说明「${secondaryTopic}」的具体内容与建议。`,
            MAX_FOLLOWUP_PROMPT_CHARS,
          ),
          intent: 'explain',
          ...(runRef ? { references: [runRef] } : {}),
        });
      }
    } else {
      raw.push({
        id: `${input.messageId}_2`,
        label: runRef ? '各阶段执行明细' : '结合场景说明',
        prompt: runRef
          ? '请按执行阶段概述各智能体节点分别产出了哪些关键结论。'
          : '请结合实际业务场景举例说明上述方案的落地步骤。',
        intent: 'explain',
        ...(runRef ? { references: [runRef] } : {}),
      });
    }

    // 3. 提炼总结 / 行动建议（只读、无副作用）
    raw.push({
      id: `${input.messageId}_3`,
      label: runId ? '下一步建议' : '提炼三条要点',
      prompt: runId
        ? '基于本次分析结果，请给出可直接落地的后续跟进建议。'
        : '请将上面的回答提炼为三条以内的核心要点。',
      intent: runId ? 'ask' : 'summarize',
      ...(runRef ? { references: [runRef] } : {}),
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
