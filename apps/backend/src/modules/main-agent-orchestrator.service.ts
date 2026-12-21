import { Injectable } from '@nestjs/common';
import {
  ProtocolStreamSanitizer,
  type ConversationRunDigest,
  type ConversationToolDefinition,
  type MainAgentHistoryMessage,
  type MainAgentStreamEvent,
  type MainAgentToolExecutor,
  type MainAgentTurnResult,
  type ProtocolLeakDiagnostics,
} from '@studio/agent-protocol';

export interface RunMainAgentTurnParams {
  applicationName: string;
  applicationDescription: string;
  mainAgentPrompt?: string | null;
  history: MainAgentHistoryMessage[];
  runDigests: ConversationRunDigest[];
  tools: ConversationToolDefinition[];
  toolExecutor: MainAgentToolExecutor;
  trigger: 'user_message' | 'workflow_wakeup';
  wakeupContext?: {
    runId: string;
    workflowName: string;
    eventType: 'workflow.completed' | 'workflow.failed' | 'human_task.created';
    humanTaskId?: string;
    humanPrompt?: string;
    citationGuide?: Array<{
      index: number;
      id: string;
      refType: string;
      label: string;
      detail?: string;
    }>;
  };
  useRealLlm: boolean;
  deltaPaceMs: number;
  signal?: AbortSignal;
  onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void;
}

interface ChatCompletionMessageParam {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Main Agent turn aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Main Agent turn aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function emitPacedDeltas(
  text: string,
  paceMs: number,
  emit: (delta: string) => Promise<void> | void,
  signal?: AbortSignal,
): Promise<void> {
  if (!text) return;
  if (paceMs <= 0) {
    await emit(text);
    return;
  }
  const chunkSize = 8;
  for (let i = 0; i < text.length; i += chunkSize) {
    if (signal?.aborted) throw new Error('Main Agent turn aborted');
    await emit(text.slice(i, i + chunkSize));
    if (i + chunkSize < text.length) {
      await sleep(paceMs, signal);
    }
  }
}

function buildMainAgentSystemPrompt(params: RunMainAgentTurnParams): string {
  const workflowToolNames = params.tools
    .filter((t) => t.kind === 'workflow_start')
    .map((t) => `${t.name}（${t.workflowName ?? t.workflowId}）`)
    .join('、');

  const digestBlock =
    params.runDigests.length > 0
      ? `\n\n【当前会话最近的工作流运行摘要（L1 Run Digest，勿编造未出现的字段）】\n${JSON.stringify(
          params.runDigests,
          null,
          2,
        )}`
      : '\n\n【当前会话尚未启动过工作流运行】';

  const customPrompt = params.mainAgentPrompt?.trim()
    ? `\n\n【应用级主 Agent 角色指令】\n${params.mainAgentPrompt.trim()}`
    : '';

  return [
    `你是「${params.applicationName}」的主对话智能体（Main Agent），负责与企业用户自然对话、理解意图、按需异步调度已发布的工作流能力并解释结果。`,
    params.applicationDescription ? `应用职责：${params.applicationDescription}` : '',
    workflowToolNames ? `当前可调用的工作流工具：${workflowToolNames}。` : '',
    '严格遵循以下对话与编排规则：',
    '1. 普通问候、能力介绍、概念解释（如“你好”、“你能做什么”、“什么是差异率”）：直接自然地用中文回答，绝对不要启动工作流。',
    '2. 启动工作流前必须检查必填参数：若用户要求执行业务任务但未给出必填参数（例如出库核验未提供 batchId 批次号，且用户不是在点“标准业务任务”演示），必须先向用户礼貌追问缺失参数（可提示示例格式如 BATCH-2026-001），严禁自行编造关键业务参数。若工具返回 status="missing_parameters"，立刻据此向用户追问。',
    '3. 当用户明确提供参数并要求执行复杂业务任务时，调用对应的 start_workflow_* 工具；该工具会异步立刻返回 runId（status="accepted"）。调用成功后，用 1–2 句简明中文说明已启动哪个流程、后续会按既定步骤自动执行并实时更新卡片与拓扑，切勿假装流程已经完成。',
    '4. 当用户追问历史或当前工作流的执行原因、异常明细、节点结论时（如“为什么刚才判定不通过？”），优先阅读 L1 Run Digest 或调用 get_workflow_node_detail / get_workflow_result 下钻查证并直接解答，绝对不要重新启动整个工作流。',
    '5. 当后台工作流仍在运行、用户顺便提出其他问题或要求取消时，正常回答或调用 cancel_workflow / get_workflow_status。',
    '6. 若存在等待人工审批的任务（pendingHumanTasks）且用户明确表示同意/放行/驳回，调用 provide_human_input 提交用户决策并反馈结果。',
    '7. 当收到系统唤醒通知（workflow_wakeup）时，用 2–3 句精炼、业务化的中文汇报最终结论与关键变化；由于系统会在正文下方直接挂载经 Runtime 校验的权威指标与业务对象卡片，请不要在正文中重复铺陈整张 Markdown 指标表或原始 JSON，也不要编造未出现的数值。',
    customPrompt,
    digestBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

function resolveLlmConfig(): { apiKey: string; baseUrl: string; model: string } | null {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return null;
  const baseUrl = (process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com').replace(
    /\/+$/,
    '',
  );
  const model = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
  return { apiKey, baseUrl, model };
}

@Injectable()
export class MainAgentOrchestratorService {
  async runTurn(params: RunMainAgentTurnParams): Promise<MainAgentTurnResult> {
    const llm = resolveLlmConfig();
    if (params.useRealLlm && llm) {
      try {
        return await this.runWithOpenAiCompat(params, llm);
      } catch (err) {
        if (params.signal?.aborted) throw err;
        return this.runWithLocalFallback(params);
      }
    }
    return this.runWithLocalFallback(params);
  }

  private async runWithOpenAiCompat(
    params: RunMainAgentTurnParams,
    llm: { apiKey: string; baseUrl: string; model: string },
  ): Promise<MainAgentTurnResult> {
    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: buildMainAgentSystemPrompt(params) },
    ];
    for (const h of params.history.slice(-12)) {
      if (!h.content.trim()) continue;
      messages.push({
        role: h.role === 'user' ? 'user' : 'assistant',
        content: h.content,
      });
    }

    if (params.trigger === 'workflow_wakeup' && params.wakeupContext) {
      const wc = params.wakeupContext;
      const guideLines =
        wc.eventType === 'workflow.completed' && wc.citationGuide && wc.citationGuide.length > 0
          ? `\n可选真实引用编号：\n${wc.citationGuide
              .map((g) => `- [${g.index}] ${g.label}${g.detail ? `（${g.detail}）` : ''}`)
              .join('\n')}`
          : '';
      const wakeupInstruction =
        wc.eventType === 'human_task.created'
          ? `[系统异步通知] 工作流「${wc.workflowName}」（runId=${wc.runId}）已进入人工审批挂起状态，待处理任务 ID=${wc.humanTaskId ?? ''}。提示：${wc.humanPrompt ?? '请确认是否放行'}。`
          : wc.eventType === 'workflow.failed'
            ? `[系统异步通知] 工作流「${wc.workflowName}」（runId=${wc.runId}）执行失败。请结合 Run Digest 用简明中文说明失败原因与建议处理方式。`
            : `[系统异步通知] 工作流「${wc.workflowName}」（runId=${wc.runId}）已全部执行完成。请结合 Run Digest 用 2–3 句精炼中文概述最终业务结论与处理结果。${guideLines}`;
      messages.push({ role: 'user', content: wakeupInstruction });
    }

    const activeTools =
      params.trigger === 'workflow_wakeup'
        ? params.tools.filter((t) => t.kind === 'workflow_read')
        : params.tools;
    const openAiTools = activeTools.map((t) => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parametersSchema,
      },
    }));

    const triggeredRunIds: string[] = [];
    const toolCalls: MainAgentTurnResult['toolCalls'] = [];
    const leakedRawAll: string[] = [];
    let accumulatedText = '';

    for (let round = 0; round < 4; round++) {
      if (params.signal?.aborted) throw new Error('Main Agent turn aborted');
      const res = await fetch(`${llm.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llm.apiKey}`,
        },
        body: JSON.stringify({
          model: llm.model,
          messages,
          temperature: 0.25,
          stream: true,
          ...(round < 3 && openAiTools.length > 0
            ? { tools: openAiTools, tool_choice: 'auto' }
            : {}),
        }),
        signal: params.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`LLM upstream returned HTTP ${res.status}`);
      }

      let roundText = '';
      const sanitizer = new ProtocolStreamSanitizer();
      const pendingCalls = new Map<number, { id: string; name: string; arguments: string }>();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          let parsed: {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          };
          try {
            parsed = JSON.parse(payload) as typeof parsed;
          } catch {
            continue;
          }
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;
          if (delta.content) {
            const cleanDelta = sanitizer.push(delta.content);
            if (cleanDelta.length > 0) {
              roundText += cleanDelta;
              accumulatedText += cleanDelta;
              await params.onEvent?.({ type: 'text_delta', text: cleanDelta });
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
      }

      const tail = sanitizer.flush();
      if (tail.length > 0) {
        roundText += tail;
        accumulatedText += tail;
        await params.onEvent?.({ type: 'text_delta', text: tail });
      }
      const roundDiag = sanitizer.getDiagnostics();
      if (roundDiag) leakedRawAll.push(...roundDiag.leakedProtocolRaw);

      if (pendingCalls.size === 0) break;

      const callList = Array.from(pendingCalls.values());
      messages.push({
        role: 'assistant',
        content: roundText || null,
        tool_calls: callList.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.arguments || '{}' },
        })),
      });

      for (const tc of callList) {
        let parsedArgs: Record<string, unknown>;
        try {
          parsedArgs = JSON.parse(tc.arguments || '{}') as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }
        await params.onEvent?.({
          type: 'tool_call_requested',
          callId: tc.id,
          toolName: tc.name,
          args: parsedArgs,
        });
        const out = await params.toolExecutor.execute(tc.id, tc.name, parsedArgs);
        if (out.runId) triggeredRunIds.push(out.runId);
        toolCalls.push({
          callId: tc.id,
          toolName: tc.name,
          args: parsedArgs,
          result: out.result,
          runId: out.runId,
        });
        await params.onEvent?.({
          type: 'tool_call_resolved',
          callId: tc.id,
          toolName: tc.name,
          result: out.result,
          runId: out.runId,
        });
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(out.result),
        });
      }
    }

    const protocolDiagnostics: ProtocolLeakDiagnostics | undefined =
      leakedRawAll.length > 0
        ? {
            leakedProtocolCount: leakedRawAll.length,
            leakedProtocolRaw: leakedRawAll,
            note: '检测到上游模型在正文流中输出了原始工具协议标记，已在运行时边界自动拦截',
          }
        : undefined;

    return {
      finalText: accumulatedText.trim() || '已为您处理完毕。',
      triggeredRunIds,
      toolCalls,
      ...(protocolDiagnostics ? { protocolDiagnostics } : {}),
    };
  }

  private async runWithLocalFallback(
    params: RunMainAgentTurnParams,
  ): Promise<MainAgentTurnResult> {
    const triggeredRunIds: string[] = [];
    const toolCalls: MainAgentTurnResult['toolCalls'] = [];

    const emitText = async (text: string): Promise<MainAgentTurnResult> => {
      await emitPacedDeltas(
        text,
        params.deltaPaceMs,
        async (delta) => {
          await params.onEvent?.({ type: 'text_delta', text: delta });
        },
        params.signal,
      );
      return { finalText: text, triggeredRunIds, toolCalls };
    };

    if (params.trigger === 'workflow_wakeup' && params.wakeupContext) {
      const wc = params.wakeupContext;
      const digest = params.runDigests.find((d) => d.runId === wc.runId) ?? params.runDigests[0];
      if (wc.eventType === 'human_task.created') {
        return emitText(
          `工作流「${wc.workflowName}」已运行到人工复核节点：**${wc.humanPrompt ?? '请确认是否放行'}**。你可以在上方审批卡片中直接点击处理，也可以直接回复我“同意放行”或“驳回”。`,
        );
      }
      if (wc.eventType === 'workflow.failed') {
        return emitText(
          `工作流「${wc.workflowName}」（\`${wc.runId}\`）执行未能完成。${digest?.summaryText ?? '请查看右侧执行拓扑中的异常节点详情，或调整输入参数后重新发起。'}`,
        );
      }
      const citeHint =
        wc.citationGuide && wc.citationGuide.length > 0
          ? ` 关键依据可点击下方引用标签核查 [${wc.citationGuide[0]!.index}]。`
          : '';
      const summaryLine = digest?.summaryText
        ? `核心结论：${digest.summaryText}`
        : '所有节点已完成校验并生成最新业务简报。';
      return emitText(
        `工作流「${wc.workflowName}」已执行完成。${summaryLine} 权威指标卡片与相关单据已直接呈现在下方，无需重复整理数据表。${citeHint}`,
      );
    }

    const lastUser =
      [...params.history].reverse().find((m) => m.role === 'user')?.content.trim() ?? '';
    const workflowTools = params.tools.filter((t) => t.kind === 'workflow_start');
    const latestDigest = params.runDigests[0];

    // 1. Greeting / capability introduction / concept Q&A — never trigger workflow!
    if (
      /^(你好|您好|hi|hello|在吗|早上好|下午好|谢谢|感谢)[!！。.?？\s]*$/i.test(lastUser) ||
      /(你能做什么|你可以做什么|你是谁|怎么用|有什么功能|帮我介绍|介绍一下|什么是差异率|解释一下)/.test(
        lastUser,
      )
    ) {
      const capList = workflowTools
        .map((t) => `- **${t.workflowName ?? t.name}**：${t.description}`)
        .join('\n');
      return emitText(
        [
          `你好！我是「${params.applicationName}」的主智能体助手。`,
          params.applicationDescription || '我可以理解你的业务意图，按需调度后台多智能体工作流并为你解读结果。',
          capList ? `\n当前已接入的工作流能力：\n${capList}` : '',
          '\n你可以直接向我提问概念、让我核对指定批次（如「请核对批次 BATCH-2026-001 的出库差异」），或在流程执行期间随时追问进度与原因。',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }

    // 2. Cancel active workflow
    const activeDigest = params.runDigests.find(
      (d) =>
        d.status === 'running' || d.status === 'waiting_human' || d.status === 'pending',
    );
    if (activeDigest && /(取消|停止|中止|算了|不要跑了)/.test(lastUser)) {
      const callId = `call_cancel_${Date.now()}`;
      const args = { runId: activeDigest.runId };
      await params.onEvent?.({
        type: 'tool_call_requested',
        callId,
        toolName: 'cancel_workflow',
        args,
      });
      const out = await params.toolExecutor.execute(callId, 'cancel_workflow', args);
      toolCalls.push({ callId, toolName: 'cancel_workflow', args, result: out.result });
      await params.onEvent?.({
        type: 'tool_call_resolved',
        callId,
        toolName: 'cancel_workflow',
        result: out.result,
      });
      return emitText(
        `已为你取消正在运行的工作流实例（${activeDigest.runId}）。如需调整参数后重新发起，随时告诉我。`,
      );
    }

    // 3. Human-in-the-loop decision via chat
    const pendingTask = params.runDigests.flatMap((d) => d.pendingHumanTasks)[0];
    if (pendingTask && /(同意|通过|放行|批准|驳回|拒绝|不通过)/.test(lastUser)) {
      const approved = !/(驳回|拒绝|不通过)/.test(lastUser);
      const callId = `call_human_${Date.now()}`;
      const args = { taskId: pendingTask.taskId, approved, comment: lastUser };
      await params.onEvent?.({
        type: 'tool_call_requested',
        callId,
        toolName: 'provide_human_input',
        args,
      });
      const out = await params.toolExecutor.execute(callId, 'provide_human_input', args);
      toolCalls.push({ callId, toolName: 'provide_human_input', args, result: out.result });
      await params.onEvent?.({
        type: 'tool_call_resolved',
        callId,
        toolName: 'provide_human_input',
        result: out.result,
      });
      return emitText(
        `已提交人工审批结论（${approved ? '同意放行' : '驳回'}），工作流已从人工节点恢复执行。`,
      );
    }

    // 4. Follow-up question on existing run
    if (
      latestDigest &&
      /(为什么|原因|刚才|上一轮|第一轮|第二轮|哪条|哪个|异常|详情|明细|进度|状态|结果是什么)/.test(
        lastUser,
      ) &&
      !/(重新|再跑|重算|新建|发起.*批次|核对批次\s*BATCH-)/i.test(lastUser)
    ) {
      const callId = `call_detail_${Date.now()}`;
      const args = { runId: latestDigest.runId };
      await params.onEvent?.({
        type: 'tool_call_requested',
        callId,
        toolName: 'get_workflow_node_detail',
        args,
      });
      const out = await params.toolExecutor.execute(callId, 'get_workflow_node_detail', args);
      toolCalls.push({ callId, toolName: 'get_workflow_node_detail', args, result: out.result });
      await params.onEvent?.({
        type: 'tool_call_resolved',
        callId,
        toolName: 'get_workflow_node_detail',
        result: out.result,
      });

      const nodes = Array.isArray(out.result.nodes)
        ? (out.result.nodes as Array<{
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

      return emitText(
        highlights
          ? `我已调取工作流「${latestDigest.workflowName}」（${latestDigest.runId}）的节点执行明细，关键记录如下：\n\n${highlights}\n\n以上结论直接来自本次运行记录，无需重新触发工作流。`
          : `工作流「${latestDigest.workflowName}」（${latestDigest.runId}）当前状态为 **${latestDigest.status}**。如需我调整参数重新执行，可以告诉我新的批次号或要求。`,
      );
    }

    // 5. Pick matching workflow tool
    let selectedTool = workflowTools[0];
    if (workflowTools.length > 1) {
      for (const candidate of workflowTools) {
        const label = `${candidate.workflowName ?? ''} ${candidate.description}`;
        if (
          (/经营|财务|管理层|简报|风险/.test(lastUser) && /经营|简报|分析/.test(label)) ||
          (/需求|架构|评审|技术方案/.test(lastUser) && /需求|架构|研发/.test(label)) ||
          (/出库|批次|BATCH-|开票|实发/i.test(lastUser) && /出库/.test(label))
        ) {
          selectedTool = candidate;
          break;
        }
      }
    }

    if (!selectedTool) {
      return emitText(
        `收到你的消息：「${lastUser}」。当前应用暂未绑定已发布的工作流，我可以先为你解答相关问题。`,
      );
    }

    const batchMatch = lastUser.match(/BATCH-[A-Z0-9-]+/i);
    const args: Record<string, unknown> = { requirement: lastUser };
    if (batchMatch) {
      args.batchId = batchMatch[0].toUpperCase();
    } else if (/标准业务任务|示例|演示/.test(lastUser)) {
      args.batchId = 'BATCH-2026-001';
    }

    const callId = `call_start_${Date.now()}`;
    await params.onEvent?.({
      type: 'tool_call_requested',
      callId,
      toolName: selectedTool.name,
      args,
    });
    const out = await params.toolExecutor.execute(callId, selectedTool.name, args);
    if (out.runId) triggeredRunIds.push(out.runId);
    toolCalls.push({
      callId,
      toolName: selectedTool.name,
      args,
      result: out.result,
      runId: out.runId,
    });
    await params.onEvent?.({
      type: 'tool_call_resolved',
      callId,
      toolName: selectedTool.name,
      result: out.result,
      runId: out.runId,
    });

    if (out.result.status === 'missing_parameters') {
      const missing = Array.isArray(out.result.missingFields)
        ? (out.result.missingFields as Array<{ key: string; label: string }>)
        : [];
      const labels = missing.map((f) => `**${f.label}**（\`${f.key}\`）`).join('、');
      return emitText(
        `在启动「${selectedTool.workflowName ?? selectedTool.name}」之前，还需要你提供必填参数：${labels || '出库批次号'}。例如你可以回复：「请核对批次 BATCH-2026-001 的出库差异」。`,
      );
    }

    if (out.result.status === 'already_running') {
      return emitText(
        `当前会话中「${selectedTool.workflowName ?? selectedTool.name}」已有正在执行的任务（\`${String(out.result.activeRunId ?? '')}\`）。你可以先继续和我交流或查看右侧执行拓扑；如需重新发起，可以先告诉我「取消当前任务」。`,
      );
    }

    const targetBatch = typeof args.batchId === 'string' ? args.batchId : null;
    return emitText(
      targetBatch
        ? `好的，我会先核对批次 ${targetBatch} 的出库实发与开票差异，核验通过后为您发起审批。`
        : `好的，我已安排「${selectedTool.workflowName ?? selectedTool.name}」协同处理当前任务，完成后为您直接汇总结论。`,
    );
  }
}
