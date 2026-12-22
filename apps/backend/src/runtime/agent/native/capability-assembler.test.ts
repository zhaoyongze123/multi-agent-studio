import { RunContext, type MCPServer } from '@openai/agents-core';
import { describe, expect, it, vi } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import {
  createSecretLeakOutputGuardrail,
  NativeCapabilityAssembler,
} from './capability-assembler.js';

describe('NativeCapabilityAssembler', () => {
  it('assembles filesystem, shell, lazy skills, and default secret-leak guardrail', () => {
    const assembler = new NativeCapabilityAssembler();
    const assembled = assembler.assemble({
      enableFilesystem: true,
      enableShell: true,
      skillDirectories: ['/tmp/skills-a'],
    });

    expect(assembled.capabilities.map((c) => c.type)).toEqual([
      'filesystem',
      'shell',
      'skills',
    ]);
    expect(assembled.outputGuardrails.map((g) => g.name)).toContain(
      'secret-leak-guardrail',
    );
  });

  it('triggers secret-leak-guardrail when output contains API key pattern', async () => {
    const guardrail = createSecretLeakOutputGuardrail();
    const factory = new NativeAgentFactory();
    const agent = factory.createAgent({
      name: 'test-agent',
      instructions: 'test',
      model: {
        async getResponse() {
          throw new Error('unused');
        },
        async *getStreamedResponse() {
          yield* [];
          throw new Error('unused');
        },
      },
    });

    const cleanRes = await guardrail.execute({
      agent,
      agentOutput: 'Total revenue is 5000.',
      context: new RunContext(),
    });
    expect(cleanRes.tripwireTriggered).toBe(false);

    const leakRes = await guardrail.execute({
      agent,
      agentOutput: 'Key is sk-1234567890abcdef123456',
      context: new RunContext(),
    });
    expect(leakRes.tripwireTriggered).toBe(true);
  });

  it('manages MCPServer connect and close lifecycle even on error', async () => {
    const assembler = new NativeCapabilityAssembler();
    const connectMock = vi.fn(async () => undefined);
    const closeMock = vi.fn(async () => undefined);
    const fakeServer = {
      name: 'mock-mcp',
      cacheToolsList: true,
      connect: connectMock,
      close: closeMock,
      listTools: vi.fn(async () => []),
      callTool: vi.fn(),
      invalidateToolsCache: vi.fn(async () => undefined),
    } as unknown as MCPServer;

    await expect(
      assembler.withConnectedMcpServers([fakeServer], async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(connectMock).toHaveBeenCalledTimes(1);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });
});
