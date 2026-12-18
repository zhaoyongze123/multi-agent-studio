import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentStreamEvent } from '@studio/agent-protocol';
import { AgentSdkRuntime, type AgentSdkRunRequest } from './agent-sdk-runtime.js';
import { IsolatedMockSystems } from '../mock-systems.js';

function stream(deltas: Array<{ delta: Record<string, unknown>; finish_reason: string | null }>) {
  const chunks = deltas
    .map(
      (choice) =>
        'data: ' +
        JSON.stringify({
          id: 'chatcmpl-sdk-test',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'deepseek-chat',
          choices: [{ index: 0, ...choice }],
        }) +
        '\n\n',
    )
    .join('');
  return new Response(chunks + 'data: [DONE]\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  });
}

function toolTurn(
  name: string,
  id: string,
  args: Record<string, unknown>,
  finishReason: string | null = 'tool_calls',
) {
  return stream([
    { delta: { role: 'assistant', content: '核验中。' }, finish_reason: null },
    {
      delta: {
        tool_calls: [
          { index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } },
        ],
      },
      finish_reason: null,
    },
    { delta: {}, finish_reason: finishReason },
  ]);
}

describe('isolated real Agent SDK runtime', () => {
  let systems: IsolatedMockSystems;
  let runtime: AgentSdkRuntime;
  let events: AgentStreamEvent[];
  let request: AgentSdkRunRequest;

  beforeEach(() => {
    vi.stubEnv('ALLOW_LOCAL_MOCK_LLM_URLS', 'true');
    systems = new IsolatedMockSystems();
    runtime = new AgentSdkRuntime(systems);
    events = [];
    request = {
      config: {
        agentId: 'sdk-test',
        name: 'SDK test',
        description: 'SDK test',
        model: 'deepseek-chat',
        systemPrompt: 'Use tools.',
        sdkToolProfile: 'outbound-analysis',
      },
      baseUrl: 'http://127.0.0.1:9000/v1',
      apiKey: 'local-test-key',
      runId: 'run-a',
      messages: [{ role: 'user', content: 'Check batch.' }],
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event),
    };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('executes actual SDK tool calls and forwards real outputs on subsequent model turns', async () => {
    systems.syncBatch('run-b', 'BATCH-01');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        toolTurn('query_outbound_batch', 'call-query', { batchId: 'BATCH-01' }),
      )
      .mockResolvedValueOnce(
        toolTurn('calculate_discrepancy', 'call-calc', { batchId: 'BATCH-01' }),
      )
      .mockResolvedValueOnce(
        toolTurn('generate_report', 'call-report', { summary: '6.25% discrepancy' }),
      )
      .mockResolvedValueOnce(
        stream([
          { delta: { role: 'assistant', content: '{"passed":false}' }, finish_reason: 'stop' },
        ]),
      );
    vi.stubGlobal('fetch', fetchMock);
    expect(await runtime.execute(request)).toEqual({
      content: '{"passed":false}',
      finishReason: 'stop',
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(
      bodies[0].tools.map((item: { function: { name: string } }) => item.function.name),
    ).toEqual(['query_outbound_batch', 'calculate_discrepancy', 'generate_report']);
    const toolMessages = bodies[3].messages.filter(
      (item: { role: string }) => item.role === 'tool',
    );
    expect(toolMessages.map((message: { tool_call_id: string }) => message.tool_call_id)).toEqual([
      'call-query',
      'call-calc',
      'call-report',
    ]);
    expect(JSON.parse(toolMessages[0].content)).toMatchObject({ runId: 'run-a', dataRevision: 1 });
    expect(JSON.parse(toolMessages[1].content)).toMatchObject({
      discrepancyRate: 0.0625,
      passed: false,
      shippedQty: 320,
      billedQty: 300,
    });
    expect(events.map((event) => event.type)).toEqual([
      'delta',
      'tool_started',
      'tool_completed',
      'delta',
      'tool_started',
      'tool_completed',
      'delta',
      'tool_started',
      'artifact',
      'tool_completed',
      'delta',
    ]);
  });

  it('keeps parallel SDK executions isolated even if provider call IDs coincide', async () => {
    systems.syncBatch('run-b', 'BATCH-01');
    const peerEvents: AgentStreamEvent[] = [];
    const results: Record<string, unknown> = {};
    let arrivals = 0;
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ role: string; content: string | Array<{ text: string }> }>;
        };
        const userContent = body.messages.find((message) => message.role === 'user')!.content;
        const key =
          typeof userContent === 'string'
            ? userContent
            : userContent.map((part) => part.text).join('');
        const result = body.messages.find((message) => message.role === 'tool');
        if (!result) {
          if (++arrivals === 2) release();
          await barrier;
          return toolTurn('calculate_discrepancy', 'same-provider-id', { batchId: 'BATCH-01' });
        }
        results[key] = JSON.parse(String(result.content));
        return stream([{ delta: { role: 'assistant', content: key }, finish_reason: 'stop' }]);
      }),
    );
    const [first, second] = await Promise.all([
      runtime.execute({ ...request, messages: [{ role: 'user', content: 'alpha' }] }),
      runtime.execute({
        ...request,
        runId: 'run-b',
        messages: [{ role: 'user', content: 'beta' }],
        onEvent: (event) => peerEvents.push(event),
      }),
    ]);
    expect(arrivals).toBe(2);
    expect(first.content).toBe('alpha');
    expect(second.content).toBe('beta');
    expect(results.alpha).toMatchObject({
      dataRevision: 1,
      discrepancyRate: 0.0625,
      passed: false,
    });
    expect(results.beta).toMatchObject({ dataRevision: 2, discrepancyRate: 0, passed: true });
    expect(events.at(-1)).toEqual({ type: 'delta', text: 'alpha' });
    expect(peerEvents.at(-1)).toEqual({ type: 'delta', text: 'beta' });
    expect(events.filter((event) => event.type === 'tool_started')).toHaveLength(1);
    expect(peerEvents.filter((event) => event.type === 'tool_started')).toHaveLength(1);
  });

  it('never executes a tool from a truncated provider turn', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        toolTurn('query_outbound_batch', 'truncated', { batchId: 'BATCH-01' }, null),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(runtime.execute(request)).rejects.toThrow();
    expect(events.some((event) => event.type === 'tool_started')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects out-of-scope model arguments through server-owned validation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValueOnce(
        toolTurn('query_outbound_batch', 'invalid', {
          batchId: 'BATCH-01',
          runId: 'another-run',
        }),
      ),
    );
    await expect(runtime.execute(request)).rejects.toThrow();
    expect(events).toContainEqual({
      type: 'tool_completed',
      callId: 'invalid',
      failed: true,
      summary: '测试业务工具执行失败',
    });
  });

  it('omits max_tokens by default and respects an explicit maxTokens override', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        stream([{ delta: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }]),
      )
      .mockResolvedValueOnce(
        stream([{ delta: { role: 'assistant', content: 'ok-2' }, finish_reason: 'stop' }]),
      );
    vi.stubGlobal('fetch', fetchMock);
    const noLimit = await runtime.execute({
      ...request,
      messages: [{ role: 'user', content: 'no limit' }],
    });
    expect(noLimit.content).toBe('ok');
    const withLimit = await runtime.execute({
      ...request,
      config: { ...request.config, maxTokens: 2048 },
      messages: [{ role: 'user', content: 'explicit limit' }],
    });
    expect(withLimit.content).toBe('ok-2');
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies[0]).not.toHaveProperty('max_tokens');
    expect(bodies[1].max_tokens).toBe(2048);
  });

  it('fails a cancelled runtime without performing tools', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    await expect(runtime.execute({ ...request, signal: controller.signal })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
});
