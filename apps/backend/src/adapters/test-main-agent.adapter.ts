import { Injectable } from '@nestjs/common';
import type {
  MainAgentAdapter,
  MainAgentStreamEvent,
  MainAgentToolExecutor,
  MainAgentTurnRequest,
  MainAgentTurnResult,
  ProtocolLeakDiagnostics,
} from '@studio/agent-protocol';
import { resolveSandboxServiceBaseUrl } from './provider-config.js';

interface StepToolCall {
  callId: string;
  toolName: string;
  args: Record<string, unknown>;
}

interface PriorToolResult extends StepToolCall {
  result: Record<string, unknown>;
  runId?: string;
}

type NdjsonFrame =
  | { type: 'text_delta'; text: string }
  | {
      type: 'step_result';
      text: string;
      toolCalls: StepToolCall[];
      done: boolean;
      followups?: string[];
      protocolDiagnostics?: ProtocolLeakDiagnostics;
    };

/**
 * @deprecated 仅保留用于 `NATIVE_AGENT_RUNTIME=false` 或 `DISABLE_LLM_BUSINESS_AGENTS=true` 的确定性测试回退路径；
 * 默认已由 `NativeMainAgentAdapter`（OpenAI Agents SDK Runner）接管。
 *
 * 隔离测试环境主 Agent 适配器（ADR 0007）。
 *
 * 通过 HTTP NDJSON 流调用独立 Sandbox Service 的 `/main-agent/step` 端点执行模型推理，
 * 工具回调仍在 `apps/backend` 本进程通过 `MainAgentToolExecutor` 执行。
 */
@Injectable()
export class TestMainAgentAdapter implements MainAgentAdapter {
  readonly source = 'test-sdk' as const;

  async runTurn(
    request: MainAgentTurnRequest,
    toolExecutor: MainAgentToolExecutor,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
  ): Promise<MainAgentTurnResult> {
    const baseUrl = resolveSandboxServiceBaseUrl();
    const priorToolResults: PriorToolResult[] = [];
    const triggeredRunIds: string[] = [];
    const leakedRawAll: string[] = [];
    let accumulatedText = '';
    let resolvedFollowups: string[] | undefined;

    for (let round = 0; round < 4; round++) {
      if (signal?.aborted) {
        throw new Error('Main Agent turn aborted');
      }

      const res = await fetch(`${baseUrl}/main-agent/step`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request,
          priorToolResults,
          round,
        }),
        signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Sandbox service /main-agent/step returned HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let stepResult: Extract<NdjsonFrame, { type: 'step_result' }> | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let frame: NdjsonFrame;
          try {
            frame = JSON.parse(line) as NdjsonFrame;
          } catch {
            continue;
          }
          if (frame.type === 'text_delta' && frame.text) {
            accumulatedText += frame.text;
            await onEvent?.({ type: 'text_delta', text: frame.text });
          } else if (frame.type === 'step_result') {
            stepResult = frame;
          }
        }
      }

      if (buffer.trim()) {
        try {
          const frame = JSON.parse(buffer.trim()) as NdjsonFrame;
          if (frame.type === 'text_delta' && frame.text) {
            accumulatedText += frame.text;
            await onEvent?.({ type: 'text_delta', text: frame.text });
          } else if (frame.type === 'step_result') {
            stepResult = frame;
          }
        } catch {
          // ignore trailing partial frame
        }
      }

      if (stepResult?.protocolDiagnostics) {
        leakedRawAll.push(...stepResult.protocolDiagnostics.leakedProtocolRaw);
      }

      if (stepResult?.followups !== undefined) {
        resolvedFollowups = stepResult.followups;
      }

      const calls = stepResult?.toolCalls ?? [];
      if (calls.length === 0 || stepResult?.done) {
        break;
      }

      for (const tc of calls) {
        await onEvent?.({
          type: 'tool_call_requested',
          callId: tc.callId,
          toolName: tc.toolName,
          args: tc.args,
        });
        const out = await toolExecutor.execute(tc.callId, tc.toolName, tc.args);
        if (out.runId) {
          triggeredRunIds.push(out.runId);
        }
        priorToolResults.push({
          callId: tc.callId,
          toolName: tc.toolName,
          args: tc.args,
          result: out.result,
          runId: out.runId,
        });
        await onEvent?.({
          type: 'tool_call_resolved',
          callId: tc.callId,
          toolName: tc.toolName,
          result: out.result,
          runId: out.runId,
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
      toolCalls: priorToolResults,
      ...(resolvedFollowups !== undefined ? { followups: resolvedFollowups } : {}),
      ...(protocolDiagnostics ? { protocolDiagnostics } : {}),
    };
  }
}
