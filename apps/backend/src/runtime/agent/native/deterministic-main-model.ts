import {
  Usage,
  type Model,
  type ModelRequest,
  type ModelResponse,
} from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import {
  isReadOnlyMessageIntent,
  type ConversationToolDefinition,
  type MainAgentTurnRequest,
} from '@studio/agent-protocol';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractExampleFromDescription(description: string): string | null {
  const match = description.match(
    /(?:例如|比如|如|e\.g\.|for example)[\s:：]*([A-Za-z0-9][A-Za-z0-9_.-]*)/i,
  );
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
    const score = labelTokens.reduce(
      (acc, token) => acc + (messageTokens.has(token) ? 1 : 0),
      0,
    );
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function parseToolResultOutput(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return { text: raw };
    }
  }
  if (raw && typeof raw === 'object') {
    const rec = raw as { type?: unknown; text?: unknown };
    if (rec.type === 'text' && typeof rec.text === 'string') {
      return parseToolResultOutput(rec.text);
    }
    return raw as Record<string, unknown>;
  }
  return {};
}

function buildTextAfterToolResult(
  toolName: string,
  args: Record<string, unknown>,
  result: Record<string, unknown>,
): string {
  if (toolName === 'cancel_workflow') {
    return `已为你取消正在运行的工作流实例（${String(args.runId ?? '')}）。如需调整参数后重新发起，随时告诉我。`;
  }
  if (toolName === 'provide_human_input') {
    const approved = Boolean(args.approved ?? true);
    return `已提交人工审批结论（${approved ? '同意放行' : '驳回'}），工作流已从人工节点恢复执行。`;
  }
  if (toolName === 'read_attachment') {
    const contentText = typeof result.contentText === 'string' ? result.contentText : '';
    return contentText
      ? `已读取附件「${String(result.name ?? '')}」的内容：\n\n${contentText.slice(0, 1200)}`
      : String(result.error ?? '该附件无法直接以文本读取。');
  }
  if (toolName === 'get_workflow_node_detail') {
    const nodes = Array.isArray(result.nodes)
      ? (result.nodes as Array<{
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
    return highlights
      ? `我已调取工作流（${String(args.runId ?? '')}）的节点执行明细，关键记录如下：\n\n${highlights}\n\n以上结论直接来自本次运行记录，无需重新触发工作流。`
      : `工作流（${String(args.runId ?? '')}）当前状态为 **${String(result.status ?? 'unknown')}**。`;
  }
  if (result.status === 'missing_parameters') {
    const missing = Array.isArray(result.missingFields)
      ? (result.missingFields as Array<{ key: string; label: string; description?: string }>)
      : [];
    const labels = missing
      .map((f) => `**${f.label}**（\`${f.key}\`${f.description ? `：${f.description}` : ''}）`)
      .join('、');
    return `在启动工作流之前，还需要你提供必填参数：${labels || '必填参数'}。请补充后我再为你发起。`;
  }
  if (result.status === 'already_running') {
    return `当前会话中该工作流已有正在执行的任务（\`${String(result.activeRunId ?? '')}\`）。你可以先继续和我交流或查看右侧执行拓扑；如需重新发起，可以先告诉我「取消当前任务」。`;
  }
  if (result.error === 'readonly_intent_blocked') {
    return '当前为只读分析操作，不会启动或修改任何业务流程。如需执行业务任务，请直接发送明确的任务指令。';
  }
  return '好的，我已安排工作流协同处理当前任务，完成后为您直接汇总结论。';
}

type PlannedTurnOutput =
  | { kind: 'text'; text: string }
  | { kind: 'tool_call'; callId: string; toolName: string; args: Record<string, unknown> };

function planDeterministicTurn(
  request: MainAgentTurnRequest,
  modelInput: ModelRequest['input'],
): PlannedTurnOutput {
  if (Array.isArray(modelInput)) {
    const items = modelInput as Array<Record<string, unknown>>;
    const lastResultIdx = [...items]
      .reverse()
      .findIndex((item) => item?.type === 'function_call_result');
    if (lastResultIdx >= 0) {
      const actualIdx = items.length - 1 - lastResultIdx;
      const resultItem = items[actualIdx]!;
      const callId = typeof resultItem.callId === 'string' ? resultItem.callId : '';
      const toolName = typeof resultItem.name === 'string' ? resultItem.name : '';
      const matchingCall = items
        .slice(0, actualIdx)
        .reverse()
        .find((item) => item?.type === 'function_call' && item.callId === callId);
      let args: Record<string, unknown> = {};
      if (matchingCall && typeof matchingCall.arguments === 'string') {
        try {
          const parsed = JSON.parse(matchingCall.arguments);
          if (parsed && typeof parsed === 'object') {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          // ignore malformed arguments
        }
      }
      const result = parseToolResultOutput(resultItem.output);
      return { kind: 'text', text: buildTextAfterToolResult(toolName, args, result) };
    }
  }

  if (request.trigger === 'workflow_wakeup' && request.wakeupContext) {
    const wc = request.wakeupContext;
    const digest = request.runDigests.find((d) => d.runId === wc.runId) ?? request.runDigests[0];
    if (wc.eventType === 'human_task.created') {
      return {
        kind: 'text',
        text: `工作流「${digest?.workflowName ?? wc.runId}」已运行到人工复核节点。你可以在上方审批卡片中直接点击处理，也可以直接回复我“同意放行”或“驳回”。`,
      };
    }
    if (wc.eventType === 'workflow.failed') {
      return {
        kind: 'text',
        text: `工作流「${digest?.workflowName ?? wc.runId}」（\`${wc.runId}\`）执行未能完成。${digest?.summaryText ?? '请查看右侧执行拓扑中的异常节点详情，或调整输入参数后重新发起。'}`,
      };
    }
    const summaryLine = digest?.summaryText
      ? `核心结论：${digest.summaryText}`
      : '所有节点已完成校验并生成最新业务简报。';
    return {
      kind: 'text',
      text: `工作流「${digest?.workflowName ?? wc.runId}」已执行完成。${summaryLine} 权威指标卡片与相关单据已直接呈现在下方，无需重复整理数据表。`,
    };
  }

  const lastUser =
    [...request.history].reverse().find((m) => m.role === 'user')?.content.trim() ?? '';
  const workflowTools = request.tools.filter((t) => t.kind === 'workflow_start');
  const latestDigest = request.runDigests[0];

  const readonlyReferences = request.references ?? [];
  if (isReadOnlyMessageIntent(request.intent) && readonlyReferences.length > 0) {
    const labelByIntent: Record<string, string> = {
      explain: '解释',
      summarize: '总结',
      translate: '翻译',
      rewrite: '改写',
      regenerate: '重新生成',
      resummarize: '重新汇总',
    };
    const label = labelByIntent[request.intent ?? ''] ?? '只读分析';
    const lines = readonlyReferences.map((ref) => {
      const excerpt = (ref.excerpt ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
      return `- 「${ref.label ?? ref.sourceId}」：${excerpt || '（无文本摘录）'}`;
    });
    return {
      kind: 'text',
      text: `【${label}】基于你引用的内容：\n${lines.join('\n')}\n\n以上为只读分析结果，未启动任何业务流程。`,
    };
  }

  if (
    /^(你好|您好|hi|hello|在吗|早上好|下午好|谢谢|感谢)[!！。.?？\s]*$/i.test(lastUser) ||
    /(你能做什么|你可以做什么|你是谁|怎么用|有什么功能|帮我介绍|介绍一下|什么是|解释一下)/.test(
      lastUser,
    )
  ) {
    const capList = workflowTools
      .map((t) => `- **${t.workflowName ?? t.name}**：${t.description}`)
      .join('\n');
    return {
      kind: 'text',
      text: [
        '你好！我是当前应用的主智能体助手，可以理解你的业务意图，按需调度后台多智能体工作流并为你解读结果。',
        capList ? `\n当前已接入的工作流能力：\n${capList}` : '',
        '\n你可以直接向我提问概念、让我按已授权的工作流处理任务（请尽量提供工作流所需的必填参数），或在流程执行期间随时追问进度与原因。',
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  const activeDigest = request.runDigests.find(
    (d) => d.status === 'running' || d.status === 'waiting_human' || d.status === 'pending',
  );
  if (activeDigest && /(取消|停止|中止|算了|不要跑了)/.test(lastUser)) {
    return {
      kind: 'tool_call',
      callId: `call_cancel_${Date.now()}`,
      toolName: 'cancel_workflow',
      args: { runId: activeDigest.runId },
    };
  }

  const pendingTask = request.runDigests.flatMap((d) => d.pendingHumanTasks)[0];
  if (pendingTask && /(同意|通过|放行|批准|驳回|拒绝|不通过)/.test(lastUser)) {
    const approved = !/(驳回|拒绝|不通过)/.test(lastUser);
    return {
      kind: 'tool_call',
      callId: `call_human_${Date.now()}`,
      toolName: 'provide_human_input',
      args: { taskId: pendingTask.taskId, approved, comment: lastUser },
    };
  }

  if (
    latestDigest &&
    /(为什么|原因|刚才|上一轮|第一轮|第二轮|哪条|哪个|异常|详情|明细|进度|状态|结果是什么)/.test(
      lastUser,
    ) &&
    !/(重新|再跑|重算|新建|发起|启动|运行)/i.test(lastUser)
  ) {
    return {
      kind: 'tool_call',
      callId: `call_detail_${Date.now()}`,
      toolName: 'get_workflow_node_detail',
      args: { runId: latestDigest.runId },
    };
  }

  if (isReadOnlyMessageIntent(request.intent)) {
    return {
      kind: 'text',
      text: '当前为只读分析操作，不会启动或修改任何业务流程。如需执行业务任务，请直接发送明确的任务指令。',
    };
  }

  const selectedTool = pickWorkflowTool(workflowTools, lastUser);
  if (!selectedTool) {
    return {
      kind: 'text',
      text: `收到你的消息：「${lastUser}」。当前应用暂未绑定已发布的工作流，我可以先为你解答相关问题。`,
    };
  }

  return {
    kind: 'tool_call',
    callId: `call_start_${Date.now()}`,
    toolName: selectedTool.name,
    args: extractWorkflowArgsFromMessage(selectedTool, lastUser),
  };
}

function toModelResponse(planned: PlannedTurnOutput, turnSeq: number): ModelResponse {
  if (planned.kind === 'tool_call') {
    return {
      responseId: `resp_det_${turnSeq}`,
      usage: new Usage({ inputTokens: 10, outputTokens: 10, totalTokens: 20 }),
      output: [
        {
          type: 'function_call',
          id: `fc_${turnSeq}`,
          callId: planned.callId,
          name: planned.toolName,
          arguments: JSON.stringify(planned.args),
          status: 'completed',
        },
      ],
    };
  }
  return {
    responseId: `resp_det_${turnSeq}`,
    usage: new Usage({ inputTokens: 10, outputTokens: 10, totalTokens: 20 }),
    output: [
      {
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: planned.text }],
      },
    ],
  };
}

/**
 * 确定性 SDK Model：用于在无外部模型 API Key 或 `DISABLE_LLM_BUSINESS_AGENTS=true`
 * 的集成测试/离线环境中驱动同一个 OpenAI Agents SDK `Runner`。
 */
export function createDeterministicMainAgentModel(request: MainAgentTurnRequest): Model {
  let turnSeq = 0;
  return {
    async getResponse(req: ModelRequest): Promise<ModelResponse> {
      turnSeq += 1;
      const planned = planDeterministicTurn(request, req.input);
      return toModelResponse(planned, turnSeq);
    },
    async *getStreamedResponse(req: ModelRequest): AsyncIterable<StreamEvent> {
      turnSeq += 1;
      const planned = planDeterministicTurn(request, req.input);
      if (planned.kind === 'text' && planned.text) {
        yield { type: 'output_text_delta', delta: planned.text };
      }
      const usage = new Usage({ inputTokens: 10, outputTokens: 10, totalTokens: 20 });
      if (planned.kind === 'tool_call') {
        yield {
          type: 'response_done',
          response: {
            id: `resp_det_${turnSeq}`,
            usage,
            output: [
              {
                type: 'function_call',
                id: `fc_${turnSeq}`,
                callId: planned.callId,
                name: planned.toolName,
                arguments: JSON.stringify(planned.args),
                status: 'completed',
              },
            ],
          },
        };
        return;
      }
      yield {
        type: 'response_done',
        response: {
          id: `resp_det_${turnSeq}`,
          usage,
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: planned.text }],
            },
          ],
        },
      };
    },
  };
}
