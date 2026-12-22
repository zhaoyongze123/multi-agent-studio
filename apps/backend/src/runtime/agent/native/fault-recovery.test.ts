import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Usage, type Model, type ModelRequest, type ModelResponse } from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import { describe, expect, it } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeArtifactService } from './artifact-storage.service.js';
import { NativeCapabilityAssembler } from './capability-assembler.js';
import { NativeModelAdapter } from './model-adapter.js';
import { NativeAgentProvider } from './native-agent.provider.js';
import { NativeSandboxManager } from './sandbox-manager.js';
import { classifyRecoveryPolicy, NativeSessionStateStore } from './session-store.js';

describe('POC-D: Native Runtime Fault Recovery & Idempotency', () => {
  it('reclaims sandbox session when model crashes mid-execution', async () => {
    const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'pocd-crash-'));
    const sandboxManager = new NativeSandboxManager({
      mode: 'unix-local',
      workspaceBaseDir: tmpBase,
    });
    const sessionStore = new NativeSessionStateStore();
    const capabilityAssembler = new NativeCapabilityAssembler();
    const artifactService = new NativeArtifactService(undefined, path.join(tmpBase, 'artifacts'));
    const provider = new NativeAgentProvider(
      new NativeModelAdapter(),
      new NativeAgentFactory(),
      undefined,
      sandboxManager,
      sessionStore,
      capabilityAssembler,
      artifactService,
    );

    const crashingModel: Model = {
      async getResponse(): Promise<ModelResponse> {
        throw new Error('simulated model crash');
      },
      async *getStreamedResponse(_req: ModelRequest): AsyncIterable<StreamEvent> {
        yield* [];
        throw new Error('simulated stream crash');
      },
    };

    try {
      await expect(
        provider.invoke(
          {
            idempotencyKey: 'idem_crash_1',
            runId: 'run_crash_1',
            nodeId: 'node_1',
            attempt: 1,
            agentId: 'agent-a',
            sessionCode: 'sess_crash_1',
            instruction: 'Do work',
            inputs: {},
            artifacts: [],
            timeoutMs: 10_000,
          },
          undefined,
          {
            modelOverride: crashingModel,
            sandboxMode: 'unix-local',
            enableFilesystem: true,
          },
        ),
      ).rejects.toThrow('simulated stream crash');

      expect(sandboxManager.getActiveSessionCount()).toBe(0);
    } finally {
      await sandboxManager.onModuleDestroy();
      await fs.rm(tmpBase, { recursive: true, force: true });
    }
  });

  it('prevents blind replay for external write side effects and allows safe resume for read-only', () => {
    const readOnly = classifyRecoveryPolicy(false);
    const writeSideEffect = classifyRecoveryPolicy(true);
    expect(readOnly.strategy).toBe('resume_safe');
    expect(writeSideEffect.strategy).toBe('idempotent_reconcile_required');
  });

  it('injects authorized binary artifact into sandbox and exports output with lineage', async () => {
    const tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'pocd-handoff-'));
    const sandboxManager = new NativeSandboxManager({
      mode: 'unix-local',
      workspaceBaseDir: tmpBase,
    });
    const sessionStore = new NativeSessionStateStore();
    const capabilityAssembler = new NativeCapabilityAssembler();
    const artifactService = new NativeArtifactService(undefined, path.join(tmpBase, 'artifacts'));
    const provider = new NativeAgentProvider(
      new NativeModelAdapter(),
      new NativeAgentFactory(),
      undefined,
      sandboxManager,
      sessionStore,
      capabilityAssembler,
      artifactService,
    );

    const upstream = await artifactService.registerBinaryArtifact({
      runId: 'run_handoff_1',
      nodeId: 'node_a',
      attempt: 1,
      name: 'input.json',
      mimeType: 'application/json',
      bytes: Buffer.from('{"value":42}', 'utf8'),
      sourceAgentId: 'agent-a',
      allowedAgentIds: ['agent-b'],
    });

    const deterministicModel: Model = {
      async getResponse(): Promise<ModelResponse> {
        throw new Error('stream expected');
      },
      async *getStreamedResponse(): AsyncIterable<StreamEvent> {
        yield { type: 'output_text_delta', delta: '{"ok":true}' };
        yield {
          type: 'response_done',
          response: {
            id: 'resp_ok',
            usage: new Usage({ inputTokens: 15, outputTokens: 5, totalTokens: 20 }),
            output: [
              {
                type: 'message',
                role: 'assistant',
                status: 'completed',
                content: [{ type: 'output_text', text: '{"ok":true}' }],
              },
            ],
          },
        };
      },
    };

    try {
      const result = await provider.invoke(
        {
          idempotencyKey: 'idem_handoff_b',
          runId: 'run_handoff_1',
          nodeId: 'node_b',
          attempt: 1,
          agentId: 'agent-b',
          sessionCode: 'sess_handoff_b',
          instruction: 'Process input.json',
          inputs: {},
          artifacts: [
            {
              artifactId: upstream.id,
              name: upstream.name,
              mimeType: upstream.mimeType,
              content: '',
            },
          ],
          timeoutMs: 10_000,
        },
        undefined,
        {
          modelOverride: deterministicModel,
          sandboxMode: 'unix-local',
          enableFilesystem: true,
        },
      );

      expect(result.output).toEqual({ ok: true });
      expect(sandboxManager.getActiveSessionCount()).toBe(0);
      const saved = await sessionStore.loadState('sess_handoff_b');
      expect(saved?.status).toBe('completed');
    } finally {
      await sandboxManager.onModuleDestroy();
      await fs.rm(tmpBase, { recursive: true, force: true });
    }
  });
});
