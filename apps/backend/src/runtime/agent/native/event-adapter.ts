import type { ModelResponse, RunStreamEvent } from '@openai/agents-core';
import {
  ProtocolStreamSanitizer,
  type AgentStreamEvent,
  type AgentUsageMetrics,
  type MainAgentStreamEvent,
  type ProtocolLeakDiagnostics,
} from '@studio/agent-protocol';
import {
  AgentInvocationCancelledError,
  AgentInvocationTimeoutError,
} from '../../../adapters/a2a-agent.adapter.js';

function readToolIdentity(rawItem: unknown): { callId: string; toolName: string } {
  const rec = rawItem && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {};
  const callId =
    typeof rec.callId === 'string' && rec.callId.trim()
      ? rec.callId
      : typeof rec.id === 'string' && rec.id.trim()
        ? rec.id
        : 'tool_call';
  const toolName =
    typeof rec.name === 'string' && rec.name.trim()
      ? rec.name
      : typeof rec.type === 'string' && rec.type.trim()
        ? rec.type
        : 'tool';
  return { callId, toolName };
}

function readOutputTextDelta(event: RunStreamEvent): string | null {
  if (event.type !== 'raw_model_stream_event') return null;
  const data = event.data as { type?: unknown; delta?: unknown } | undefined;
  if (data?.type === 'output_text_delta' && typeof data.delta === 'string') {
    return data.delta;
  }
  return null;
}

export async function pumpAgentStreamEvents(
  stream: AsyncIterable<RunStreamEvent>,
  onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
): Promise<{ visibleText: string; protocolDiagnostics?: ProtocolLeakDiagnostics }> {
  const sanitizer = new ProtocolStreamSanitizer();
  let visibleText = '';

  for await (const event of stream) {
    const delta = readOutputTextDelta(event);
    if (delta !== null) {
      const clean = sanitizer.push(delta);
      if (clean) {
        visibleText += clean;
        await onEvent?.({ type: 'delta', text: clean });
      }
      continue;
    }

    if (event.type === 'run_item_stream_event') {
      if (event.item.type === 'tool_call_item') {
        const { callId, toolName } = readToolIdentity(event.item.rawItem);
        await onEvent?.({ type: 'tool_started', callId, toolName });
      } else if (event.item.type === 'tool_call_output_item') {
        const { callId, toolName } = readToolIdentity(event.item.rawItem);
        await onEvent?.({ type: 'tool_completed', callId, summary: toolName });
      }
    }
  }

  const tail = sanitizer.flush();
  if (tail) {
    visibleText += tail;
    await onEvent?.({ type: 'delta', text: tail });
  }

  const diagnostics = sanitizer.getDiagnostics();
  return {
    visibleText,
    ...(diagnostics ? { protocolDiagnostics: diagnostics } : {}),
  };
}

export async function pumpMainAgentStreamEvents(
  stream: AsyncIterable<RunStreamEvent>,
  onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
): Promise<{ visibleText: string; protocolDiagnostics?: ProtocolLeakDiagnostics }> {
  const sanitizer = new ProtocolStreamSanitizer();
  let visibleText = '';

  for await (const event of stream) {
    const delta = readOutputTextDelta(event);
    if (delta !== null) {
      const clean = sanitizer.push(delta);
      if (clean) {
        visibleText += clean;
        await onEvent?.({ type: 'text_delta', text: clean });
      }
    }
  }

  const tail = sanitizer.flush();
  if (tail) {
    visibleText += tail;
    await onEvent?.({ type: 'text_delta', text: tail });
  }

  const diagnostics = sanitizer.getDiagnostics();
  return {
    visibleText,
    ...(diagnostics ? { protocolDiagnostics: diagnostics } : {}),
  };
}

export function extractUsageMetrics(
  rawResponses: readonly ModelResponse[],
  modelName?: string,
): AgentUsageMetrics | undefined {
  if (!rawResponses.length) return undefined;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;
  let cachedTokens = 0;
  let hasAny = false;

  for (const res of rawResponses) {
    const u = res.usage;
    if (!u) continue;
    hasAny = true;
    inputTokens += u.inputTokens ?? 0;
    outputTokens += u.outputTokens ?? 0;
    totalTokens += u.totalTokens ?? (u.inputTokens ?? 0) + (u.outputTokens ?? 0);
    for (const detail of u.inputTokensDetails ?? []) {
      if (typeof detail.cached_tokens === 'number') {
        cachedTokens += detail.cached_tokens;
      }
    }
  }

  if (!hasAny) return undefined;
  return {
    inputTokens,
    outputTokens,
    totalTokens,
    ...(cachedTokens > 0 ? { cachedTokens } : {}),
    ...(modelName ? { modelName } : {}),
  };
}

export function classifyRuntimeError(
  error: unknown,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  agentId: string,
): Error {
  if (error instanceof AgentInvocationCancelledError || error instanceof AgentInvocationTimeoutError) {
    return error;
  }
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error && reason.name === 'TimeoutError') {
      return new AgentInvocationTimeoutError(`Native agent "${agentId}" timed out after ${timeoutMs}ms`);
    }
    return new AgentInvocationCancelledError(`Native agent "${agentId}" invocation was cancelled`);
  }
  return error instanceof Error ? error : new Error(String(error));
}
