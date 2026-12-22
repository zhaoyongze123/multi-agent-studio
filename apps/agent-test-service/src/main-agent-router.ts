import express, { type Router } from 'express';
import OpenAI from 'openai';
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/chat/completions';
import {
  isReadOnlyMessageIntent,
  ProtocolStreamSanitizer,
  type ConversationToolDefinition,
  type MainAgentTurnRequest,
  type ProtocolLeakDiagnostics,
} from '@studio/agent-protocol';
import { createSafeModelFetch, validateSafeModelBaseUrl } from './url-security.js';

export interface MainAgentPriorToolCall {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  runId?: string;
}

export interface MainAgentStepRequestBody {
  request: MainAgentTurnRequest;
  priorToolResults?: MainAgentPriorToolCall[];
  round?: number;
}

export interface MainAgentStepToolCall {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
}

function isModelNotFoundError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    status === 404 ||
    (status === 400 && /model|not exist|not found|invalid/i.test(msg)) ||
    /model not exist|model_not_found/i.test(msg)
  );
}

const FOLLOWUPS_MARKER = '<!--FOLLOWUPS:';

/**
 * 从主 Agent 回答末尾解析并剥离结构化追问标记 `<!--FOLLOWUPS:[...]-->`（0 额外模型调用）。
 */
export function extractTrailingFollowups(rawText: string): {
  content: string;
  followups?: string[];
} {
  const idx = rawText.lastIndexOf(FOLLOWUPS_MARKER);
  if (idx < 0) return { content: rawText };
  const afterMarker = rawText.slice(idx + FOLLOWUPS_MARKER.length);
  const closeIdx = afterMarker.indexOf('-->');
  if (closeIdx < 0) {
    return { content: rawText.slice(0, idx).trimEnd() };
  }
  const jsonPart = afterMarker.slice(0, closeIdx).trim();
  const tailAfterClose = afterMarker.slice(closeIdx + 3).trim();
  const content = (rawText.slice(0, idx) + (tailAfterClose ? `\n${tailAfterClose}` : '')).trimEnd();
  try {
    const parsed = JSON.parse(jsonPart);
    if (Array.isArray(parsed)) {
      const followups = parsed
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
        .slice(0, 3);
      return { content, followups };
    }
  } catch {
    // malformed marker JSON -> strip marker without followups
  }
  return { content };
}

function getSafePrefixLengthBeforeMarker(buf: string): number {
  const fullIdx = buf.indexOf(FOLLOWUPS_MARKER);
  if (fullIdx >= 0) return fullIdx;
  const maxCheck = Math.min(buf.length, FOLLOWUPS_MARKER.length - 1);
  for (let len = maxCheck; len >= 1; len--) {
    if (FOLLOWUPS_MARKER.startsWith(buf.slice(-len))) {
      return buf.length - len;
    }
  }
  return buf.length;
}

export function buildSystemPrompt(req: MainAgentTurnRequest): string {
  const workflowToolNames = req.tools
    .filter((t) => t.kind === 'workflow_start')
    .map((t) => `${t.name}（${t.workflowName ?? t.workflowId}）`)
    .join('、');

  const digestBlock =
    req.runDigests.length > 0
      ? `\n\n【当前会话最近的工作流运行摘要（L1 Run Digest，勿编造未出现的字段）】\n${JSON.stringify(
          req.runDigests,
          null,
          2,
        )}`
      : '\n\n【当前会话尚未启动过工作流运行】';

  const attachments = req.attachments ?? [];
  const attachmentBlock =
    attachments.length > 0
      ? `\n\n【用户随本条消息上传的附件（仅资源引用，不含完整二进制内容）】\n${attachments
          .map(
            (a) =>
              `- ${a.name}（id=${a.id}，${a.mimeType}，${a.sizeBytes} 字节）`,
          )
          .join('\n')}\n如需理解附件文本内容，请调用 read_attachment 工具；是否读取、直接回答或调用工作流由你决定。`
      : '';

  const references = req.references ?? [];
  const referenceBlock =
    references.length > 0
      ? `\n\n【用户本条消息引用的内容（已由服务端校验来源）】\n${references
          .map((ref, index) => {
            const meta = [
              `kind=${ref.kind}`,
              `sourceId=${ref.sourceId}`,
              ...(ref.runId ? [`runId=${ref.runId}`] : []),
              ...(ref.version !== undefined ? [`version=v${ref.version}`] : []),
              ...(ref.locator ? [`locator=${JSON.stringify(ref.locator)}`] : []),
            ].join(', ');
            const excerpt = ref.excerpt ? `\n  摘录：${ref.excerpt}` : '';
            return `${index + 1}. 「${ref.label ?? ref.sourceId}」（${meta}）${excerpt}`;
          })
          .join('\n')}`
      : '';

  const intentBlock = isReadOnlyMessageIntent(req.intent)
    ? '\n\n【当前操作意图：只读分析】仅基于用户引用的内容和既有执行记录进行解释/总结/翻译/改写，禁止调用任何启动工作流、取消流程或提交审批等会改变业务状态的工具。'
    : req.intent === 'execute'
      ? '\n\n【当前操作意图：重新执行】用户已明确要求重新执行，可调用工作流启动工具创建新的执行。'
      : '';

  return [
    req.systemInstruction,
    workflowToolNames ? `当前可调用的工作流工具：${workflowToolNames}。` : '',
    '严格遵循以下对话与编排规则：',
    '1. 普通问候、能力介绍、概念解释（如“你好”、“你能做什么”、“什么是…”）：直接自然地用中文回答，绝对不要启动工作流。',
    '2. 启动工作流前必须检查必填参数：若用户要求执行业务任务但未给出必填参数，必须先向用户礼貌追问缺失参数（可参考工具参数描述中的示例格式提示），严禁自行编造关键业务参数。若工具返回 status="missing_parameters"，立刻据此向用户追问。',
    '3. 当用户明确提供参数并要求执行复杂业务任务时，调用对应的 start_workflow_* 工具；该工具会异步立刻返回 runId（status="accepted"）。调用成功后，用 1–2 句简明中文说明已启动哪个流程、后续会按既定步骤自动执行并实时更新卡片与拓扑，切勿假装流程已经完成。',
    '4. 当用户追问历史或当前工作流的执行原因、异常明细、节点结论时（如“为什么刚才判定不通过？”），优先阅读 L1 Run Digest 或调用 get_workflow_node_detail / get_workflow_result 下钻查证并直接解答，绝对不要重新启动整个工作流。',
    '5. 当后台工作流仍在运行、用户顺便提出其他问题或要求取消时，正常回答或调用 cancel_workflow / get_workflow_status。',
    '6. 若存在等待人工审批的任务（pendingHumanTasks）且用户明确表示同意/放行/驳回，调用 provide_human_input 提交用户决策并反馈结果。',
    '7. 仅当不调用工具并直接输出最终中文回复时，可在回复最末尾追加一行 `<!--FOLLOWUPS:["追问1","追问2"]-->`（最多 3 条高价值、简短具体的下一步建议；若回答是抱歉/拒绝/无法识别或无需追问，则追加 `<!--FOLLOWUPS:[]-->`）。严禁在正文中提及该标记。',
    '7. 当收到系统唤醒通知（workflow_wakeup）时，用 2–3 句精炼、业务化的中文汇报最终结论与关键变化；权威指标与业务对象卡片由系统自动挂载，请勿在正文中重复铺陈整张 Markdown 指标表或原始 JSON。',
    digestBlock,
    attachmentBlock,
    referenceBlock,
    intentBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

export function toOpenAiTools(req: MainAgentTurnRequest): ChatCompletionTool[] {
  const activeTools =
    req.trigger === 'workflow_wakeup'
      ? req.tools.filter((t) => t.kind === 'workflow_read')
      : isReadOnlyMessageIntent(req.intent)
        ? req.tools.filter(
            (t) => t.kind === 'workflow_read' || t.kind === 'attachment_read',
          )
        : req.tools;
  return activeTools.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parametersSchema,
    },
  }));
}

async function runOpenAiStep(
  body: MainAgentStepRequestBody,
  writeFrame: (frame: Record<string, unknown>) => void,
  signal: AbortSignal,
): Promise<boolean> {
  const req = body.request;
  const apiKey = req.resolvedModel?.apiKey?.trim() || process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return false;

  const baseURL = await validateSafeModelBaseUrl(
    req.resolvedModel?.baseUrl?.trim() ||
      process.env.DEEPSEEK_BASE_URL?.trim() ||
      'https://api.deepseek.com',
  );
  const explicitModel =
    req.resolvedModel?.modelId?.trim() || req.modelOptions?.modelId?.trim() || '';
  const primaryModel = explicitModel || process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
  const client = new OpenAI({
    apiKey,
    baseURL,
    fetch: createSafeModelFetch(),
    timeout: 45_000,
    maxRetries: 0,
  });

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: buildSystemPrompt(req) },
  ];

  for (const h of req.history.slice(-12)) {
    if (!h.content.trim()) continue;
    messages.push({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: h.content,
    });
  }

  // 若启用了视觉能力且本轮携带图片 Data URL，将最后一条 user 消息升级为多模态内容数组
  const visionImages = (req.attachments ?? []).filter((a) => Boolean(a.imageDataUrl));
  const visionAllowed =
    req.resolvedModel?.enableVision !== false && req.modelOptions?.enableVision !== false;
  if (visionImages.length > 0 && visionAllowed) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m && m.role === 'user' && typeof m.content === 'string') {
        m.content = [
          { type: 'text', text: m.content },
          ...visionImages.map((img) => ({
            type: 'image_url' as const,
            image_url: { url: img.imageDataUrl! },
          })),
        ];
        break;
      }
    }
  }

  if (req.trigger === 'workflow_wakeup' && req.wakeupContext) {
    const wc = req.wakeupContext;
    const wakeupInstruction =
      wc.eventType === 'human_task.created'
        ? `[系统异步通知] 工作流（runId=${wc.runId}）已进入人工审批挂起状态。请简短提醒用户可在上方审批卡片点击处理，或直接回复同意/驳回意见。注意：面向用户的中文回复禁止暴露 runId、nd_* 等内部技术标识。`
        : wc.eventType === 'workflow.failed'
          ? `[系统异步通知] 工作流（runId=${wc.runId}）执行失败。请结合 Run Digest 用简明中文说明失败原因与建议处理方式。注意：面向用户的中文回复禁止暴露 runId、nd_* 等内部技术标识。`
          : `[系统异步通知] 工作流（runId=${wc.runId}）已全部执行完成。请结合 Run Digest 用 2–3 句精炼中文概述最终业务结论与处理结果。注意：面向用户的中文回复禁止暴露 runId、nd_* 等内部技术标识。`;
    messages.push({ role: 'user', content: wakeupInstruction });
  }

  const prior = body.priorToolResults ?? [];
  if (prior.length > 0) {
    messages.push({
      role: 'assistant',
      content: null,
      tool_calls: prior.map((p) => ({
        id: p.callId,
        type: 'function',
        function: { name: p.toolName, arguments: JSON.stringify(p.args ?? {}) },
      })),
    });
    for (const p of prior) {
      messages.push({
        role: 'tool',
        tool_call_id: p.callId,
        content: JSON.stringify(p.result),
      });
    }
  }

  const round = body.round ?? 0;
  const openAiTools = round < 3 ? toOpenAiTools(req) : [];
  const reasoningEffort =
    req.resolvedModel?.reasoningEffort ?? req.modelOptions?.reasoningEffort;
  const supportsReasoning =
    req.resolvedModel?.capabilities?.reasoning ?? /reasoner|r1|o1|o3|o4|thinking/i.test(primaryModel);
  const reqBase = {
    messages,
    temperature: 0.25,
    stream: true as const,
    ...(openAiTools.length > 0 ? { tools: openAiTools, tool_choice: 'auto' as const } : {}),
    ...(reasoningEffort && supportsReasoning ? { reasoning_effort: reasoningEffort } : {}),
  };

  let stream;
  try {
    stream = await client.chat.completions.create(
      { ...reqBase, model: primaryModel },
      { signal },
    );
  } catch (err) {
    if (!explicitModel && primaryModel !== 'deepseek-chat' && isModelNotFoundError(err)) {
      stream = await client.chat.completions.create(
        { ...reqBase, model: 'deepseek-chat' },
        { signal },
      );
    } else {
      throw err;
    }
  }

  let roundText = '';
  let holdback = '';
  const sanitizer = new ProtocolStreamSanitizer();
  const pendingCalls = new Map<number, { id: string; name: string; arguments: string }>();

  for await (const chunk of stream) {
    if (signal.aborted) break;
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;
    if (delta.content) {
      const clean = sanitizer.push(delta.content);
      if (clean.length > 0) {
        holdback += clean;
        if (!holdback.includes(FOLLOWUPS_MARKER)) {
          const safeLen = getSafePrefixLengthBeforeMarker(holdback);
          if (safeLen > 0) {
            const safeChunk = holdback.slice(0, safeLen);
            holdback = holdback.slice(safeLen);
            roundText += safeChunk;
            writeFrame({ type: 'text_delta', text: safeChunk });
          }
        }
      }
    }
    if (delta.tool_calls) {
      for (const tc of delta.tool_calls) {
        const entry = pendingCalls.get(tc.index) ?? {
          id: tc.id || `call_${round}_${tc.index}`,
          name: '',
          arguments: '',
        };
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.name += tc.function.name;
        if (tc.function?.arguments) entry.arguments += tc.function.arguments;
        pendingCalls.set(tc.index, entry);
      }
    }
  }

  const tail = sanitizer.flush();
  holdback += tail;
  const extracted = extractTrailingFollowups(holdback);
  if (extracted.content.length > 0) {
    roundText += extracted.content;
    writeFrame({ type: 'text_delta', text: extracted.content });
  }
  const diag = sanitizer.getDiagnostics();
  const protocolDiagnostics: ProtocolLeakDiagnostics | undefined = diag
    ? {
        leakedProtocolCount: diag.leakedProtocolCount,
        leakedProtocolRaw: diag.leakedProtocolRaw,
        note: diag.note,
      }
    : undefined;

  const toolCalls: MainAgentStepToolCall[] = Array.from(pendingCalls.values()).map((tc) => {
    let parsedArgs: Record<string, unknown>;
    try {
      parsedArgs = JSON.parse(tc.arguments || '{}') as Record<string, unknown>;
    } catch {
      parsedArgs = {};
    }
    return { callId: tc.id, toolName: tc.name, args: parsedArgs };
  });

  writeFrame({
    type: 'step_result',
    text: roundText,
    toolCalls,
    done: toolCalls.length === 0,
    ...(extracted.followups !== undefined ? { followups: extracted.followups } : {}),
    ...(protocolDiagnostics ? { protocolDiagnostics } : {}),
  });
  return true;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 从字段描述中提取示例值（如「编号（如 ORD-2026-001）」），
 * 用于在无模型兜底路径下按 Schema 示例模式提取参数，避免写死任何业务关键词。
 */
function extractExampleFromDescription(description: string): string | null {
  const match = description.match(/(?:例如|比如|如|e\.g\.|for example)[\s:：]*([A-Za-z0-9][A-Za-z0-9_.-]*)/i);
  return match?.[1] ?? null;
}

function buildPatternFromExample(example: string): RegExp | null {
  if (!/\d/.test(example)) return null;
  const prefixMatch = example.match(/^([A-Za-z][A-Za-z0-9]*)[-_]/);
  if (prefixMatch?.[1]) {
    const prefix = escapeRegExp(prefixMatch[1]);
    return new RegExp(
      `(?<![A-Za-z0-9])${prefix}[-_][A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*(?![A-Za-z0-9])`,
      'i',
    );
  }
  const parts = example
    .split(/(\d+)/)
    .map((seg) => (/^\d+$/.test(seg) ? '\\d+' : escapeRegExp(seg)));
  return new RegExp(`(?<![A-Za-z0-9])${parts.join('')}(?![A-Za-z0-9])`, 'i');
}

function coerceArgValue(type: unknown, raw: string): unknown {
  if (type === 'number') {
    const num = Number(raw);
    return Number.isFinite(num) ? num : raw;
  }
  if (type === 'boolean') {
    if (raw === 'true' || raw === '是') return true;
    if (raw === 'false' || raw === '否') return false;
    return raw;
  }
  return raw;
}

/**
 * 无模型兜底路径下的通用参数提取：
 * 1) 优先匹配显式 `key=value` / `key: value` / `key 为 value`；
 * 2) 其次从工具参数 Schema 的描述示例推导模式并在用户消息中匹配；
 * 3) 无法确定的参数一律不编造，交由工作流输入校验返回 missing_parameters。
 */
function extractWorkflowArgsFromMessage(
  tool: ConversationToolDefinition,
  lastUser: string,
): Record<string, unknown> {
  const args: Record<string, unknown> = { requirement: lastUser };
  const schema = tool.parametersSchema as {
    properties?: Record<string, { type?: string; description?: string }>;
  };
  const properties = schema.properties ?? {};

  for (const [key, prop] of Object.entries(properties)) {
    if (key === 'requirement') continue;
    if (prop.type !== 'string' && prop.type !== 'number' && prop.type !== 'boolean') continue;

    const explicitPattern = new RegExp(
      `${escapeRegExp(key)}\\s*(?:=|:|：|为|是)\\s*([^\\s,，。;；]+)`,
      'i',
    );
    const explicitMatch = lastUser.match(explicitPattern);
    if (explicitMatch?.[1]) {
      args[key] = coerceArgValue(prop.type, explicitMatch[1]);
      continue;
    }

    const example = prop.description ? extractExampleFromDescription(prop.description) : null;
    const pattern = example ? buildPatternFromExample(example) : null;
    const matched = pattern ? lastUser.match(pattern) : null;
    if (matched?.[0]) {
      args[key] = coerceArgValue(prop.type, matched[0]);
    }
  }

  return args;
}

function tokenizeForMatch(text: string): string[] {
  const tokens: string[] = [];
  const latin = text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  tokens.push(...latin);
  const cjk = text.replace(/[^\u4e00-\u9fff]/g, '');
  for (let i = 0; i < cjk.length - 1; i += 1) {
    tokens.push(cjk.slice(i, i + 2));
  }
  return tokens;
}

function pickWorkflowTool(
  workflowTools: ConversationToolDefinition[],
  lastUser: string,
): ConversationToolDefinition | undefined {
  if (workflowTools.length === 0) return undefined;
  if (workflowTools.length === 1) return workflowTools[0];

  const messageTokens = new Set(tokenizeForMatch(lastUser));
  let best = workflowTools[0]!;
  let bestScore = 0;
  for (const candidate of workflowTools) {
    const labelTokens = tokenizeForMatch(
      `${candidate.workflowName ?? ''} ${candidate.description}`,
    );
    const score = labelTokens.reduce((acc, token) => acc + (messageTokens.has(token) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function runFallbackStep(
  body: MainAgentStepRequestBody,
  writeFrame: (frame: Record<string, unknown>) => void,
): void {
  const req = body.request;
  const prior = body.priorToolResults ?? [];

  const finishText = (text: string) => {
    if (text) writeFrame({ type: 'text_delta', text });
    writeFrame({ type: 'step_result', text, toolCalls: [], done: true });
  };

  if (prior.length > 0) {
    const last = prior[prior.length - 1]!;
    if (last.toolName === 'cancel_workflow') {
      finishText(
        `已为你取消正在运行的工作流实例（${String(last.args.runId ?? '')}）。如需调整参数后重新发起，随时告诉我。`,
      );
      return;
    }
    if (last.toolName === 'provide_human_input') {
      const approved = Boolean(last.args.approved ?? true);
      finishText(
        `已提交人工审批结论（${approved ? '同意放行' : '驳回'}），工作流已从人工节点恢复执行。`,
      );
      return;
    }
    if (last.toolName === 'read_attachment') {
      const contentText = typeof last.result.contentText === 'string' ? last.result.contentText : '';
      finishText(
        contentText
          ? `已读取附件「${String(last.result.name ?? '')}」的内容：\n\n${contentText.slice(0, 1200)}`
          : String(last.result.error ?? '该附件无法直接以文本读取。'),
      );
      return;
    }
    if (last.toolName === 'get_workflow_node_detail') {
      const nodes = Array.isArray(last.result.nodes)
        ? (last.result.nodes as Array<{
            label: string;
            attempt: number;
            status: string;
            summary?: string;
          }>)
        : [];
      const highlights = nodes
        .filter((n) => n.summary)
        .slice(0, 4)
        .map((n) => `- **${n.label}（第 ${n.attempt} 轮）**：${n.summary}`)
        .join('\n');
      finishText(
        highlights
          ? `我已调取工作流（${String(last.args.runId ?? '')}）的节点执行明细，关键记录如下：\n\n${highlights}\n\n以上结论直接来自本次运行记录，无需重新触发工作流。`
          : `工作流（${String(last.args.runId ?? '')}）当前状态为 **${String(last.result.status ?? 'unknown')}**。`,
      );
      return;
    }
    if (last.result.status === 'missing_parameters') {
      const missing = Array.isArray(last.result.missingFields)
        ? (last.result.missingFields as Array<{ key: string; label: string; description?: string }>)
        : [];
      const labels = missing
        .map((f) => `**${f.label}**（\`${f.key}\`${f.description ? `：${f.description}` : ''}）`)
        .join('、');
      finishText(
        `在启动工作流之前，还需要你提供必填参数：${labels || '必填参数'}。请补充后我再为你发起。`,
      );
      return;
    }
    if (last.result.status === 'already_running') {
      finishText(
        `当前会话中该工作流已有正在执行的任务（\`${String(last.result.activeRunId ?? '')}\`）。你可以先继续和我交流或查看右侧执行拓扑；如需重新发起，可以先告诉我「取消当前任务」。`,
      );
      return;
    }
    if (last.result.error === 'readonly_intent_blocked') {
      finishText(
        '当前为只读分析操作，不会启动或修改任何业务流程。如需执行业务任务，请直接发送明确的任务指令。',
      );
      return;
    }
    finishText('好的，我已安排工作流协同处理当前任务，完成后为您直接汇总结论。');
    return;
  }

  if (req.trigger === 'workflow_wakeup' && req.wakeupContext) {
    const wc = req.wakeupContext;
    const digest = req.runDigests.find((d) => d.runId === wc.runId) ?? req.runDigests[0];
    if (wc.eventType === 'human_task.created') {
      finishText(
        `工作流「${digest?.workflowName ?? wc.runId}」已运行到人工复核节点。你可以在上方审批卡片中直接点击处理，也可以直接回复我“同意放行”或“驳回”。`,
      );
      return;
    }
    if (wc.eventType === 'workflow.failed') {
      finishText(
        `工作流「${digest?.workflowName ?? wc.runId}」（\`${wc.runId}\`）执行未能完成。${digest?.summaryText ?? '请查看右侧执行拓扑中的异常节点详情，或调整输入参数后重新发起。'}`,
      );
      return;
    }
    const summaryLine = digest?.summaryText
      ? `核心结论：${digest.summaryText}`
      : '所有节点已完成校验并生成最新业务简报。';
    finishText(
      `工作流「${digest?.workflowName ?? wc.runId}」已执行完成。${summaryLine} 权威指标卡片与相关单据已直接呈现在下方，无需重复整理数据表。`,
    );
    return;
  }

  const lastUser =
    [...req.history].reverse().find((m) => m.role === 'user')?.content.trim() ?? '';
  const workflowTools = req.tools.filter((t) => t.kind === 'workflow_start');
  const latestDigest = req.runDigests[0];

  // 只读分析意图 + 引用上下文：无模型兜底路径也使用引用内容作答，保证引用实际进入主 Agent 处理链路
  const readonlyReferences = req.references ?? [];
  if (isReadOnlyMessageIntent(req.intent) && readonlyReferences.length > 0) {
    const labelByIntent: Record<string, string> = {
      explain: '解释',
      summarize: '总结',
      translate: '翻译',
      rewrite: '改写',
      regenerate: '重新生成',
      resummarize: '重新汇总',
    };
    const label = labelByIntent[req.intent ?? ''] ?? '只读分析';
    const lines = readonlyReferences.map((ref) => {
      const excerpt = (ref.excerpt ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
      return `- 「${ref.label ?? ref.sourceId}」：${excerpt || '（无文本摘录）'}`;
    });
    finishText(
      `【${label}】基于你引用的内容：\n${lines.join('\n')}\n\n以上为只读分析结果，未启动任何业务流程。`,
    );
    return;
  }

  // 1. Greeting / capability introduction / concept Q&A
  if (
    /^(你好|您好|hi|hello|在吗|早上好|下午好|谢谢|感谢)[!！。.?？\s]*$/i.test(lastUser) ||
    /(你能做什么|你可以做什么|你是谁|怎么用|有什么功能|帮我介绍|介绍一下|什么是|解释一下)/.test(
      lastUser,
    )
  ) {
    const capList = workflowTools
      .map((t) => `- **${t.workflowName ?? t.name}**：${t.description}`)
      .join('\n');
    finishText(
      [
        '你好！我是当前应用的主智能体助手，可以理解你的业务意图，按需调度后台多智能体工作流并为你解读结果。',
        capList ? `\n当前已接入的工作流能力：\n${capList}` : '',
        '\n你可以直接向我提问概念、让我按已授权的工作流处理任务（请尽量提供工作流所需的必填参数），或在流程执行期间随时追问进度与原因。',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    return;
  }

  // 2. Cancel active workflow
  const activeDigest = req.runDigests.find(
    (d) => d.status === 'running' || d.status === 'waiting_human' || d.status === 'pending',
  );
  if (activeDigest && /(取消|停止|中止|算了|不要跑了)/.test(lastUser)) {
    writeFrame({
      type: 'step_result',
      text: '',
      toolCalls: [
        {
          callId: `call_cancel_${Date.now()}`,
          toolName: 'cancel_workflow',
          args: { runId: activeDigest.runId },
        },
      ],
      done: false,
    });
    return;
  }

  // 3. Human-in-the-loop decision
  const pendingTask = req.runDigests.flatMap((d) => d.pendingHumanTasks)[0];
  if (pendingTask && /(同意|通过|放行|批准|驳回|拒绝|不通过)/.test(lastUser)) {
    const approved = !/(驳回|拒绝|不通过)/.test(lastUser);
    writeFrame({
      type: 'step_result',
      text: '',
      toolCalls: [
        {
          callId: `call_human_${Date.now()}`,
          toolName: 'provide_human_input',
          args: { taskId: pendingTask.taskId, approved, comment: lastUser },
        },
      ],
      done: false,
    });
    return;
  }

  // 4. Follow-up question on existing run
  if (
    latestDigest &&
    /(为什么|原因|刚才|上一轮|第一轮|第二轮|哪条|哪个|异常|详情|明细|进度|状态|结果是什么)/.test(
      lastUser,
    ) &&
    !/(重新|再跑|重算|新建|发起|启动|运行)/i.test(lastUser)
  ) {
    writeFrame({
      type: 'step_result',
      text: '',
      toolCalls: [
        {
          callId: `call_detail_${Date.now()}`,
          toolName: 'get_workflow_node_detail',
          args: { runId: latestDigest.runId },
        },
      ],
      done: false,
    });
    return;
  }

  // 5. Pick matching workflow tool（按工具名称/描述与用户消息的通用词元匹配，不写死业务关键词）
  const selectedTool = pickWorkflowTool(workflowTools, lastUser);

  if (!selectedTool) {
    finishText(`收到你的消息：「${lastUser}」。当前应用暂未绑定已发布的工作流，我可以先为你解答相关问题。`);
    return;
  }

  // 参数由工具 Schema 描述与用户消息通用提取，缺失的必填参数交由输入校验反馈
  const args = extractWorkflowArgsFromMessage(selectedTool, lastUser);

  writeFrame({
    type: 'step_result',
    text: '',
    toolCalls: [
      {
        callId: `call_start_${Date.now()}`,
        toolName: selectedTool.name,
        args,
      },
    ],
    done: false,
  });
}

export function createMainAgentRouter(): Router {
  const router = express.Router();

  router.post('/step', async (req, res) => {
    const body = (req.body ?? {}) as MainAgentStepRequestBody;
    if (!body.request) {
      res.status(400).json({ message: 'Missing MainAgentTurnRequest payload' });
      return;
    }

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.flushHeaders();

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const writeFrame = (frame: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`${JSON.stringify(frame)}\n`);
      }
    };

    try {
      const handledByLlm = await runOpenAiStep(body, writeFrame, controller.signal);
      if (!handledByLlm) {
        runFallbackStep(body, writeFrame);
      }
    } catch {
      if (!controller.signal.aborted) {
        runFallbackStep(body, writeFrame);
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  return router;
}
