import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  Usage,
  type MCPServer,
  type Model,
  type ModelResponse,
} from '@openai/agents-core';
import type { StreamEvent } from '@openai/agents-core/types';
import { describe, expect, it, vi } from 'vitest';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeCapabilityAssembler } from './capability-assembler.js';
import type { NativeMcpConnectorRegistry } from './mcp-connector.registry.js';
import { NativeModelAdapter } from './model-adapter.js';
import {
  NativeAgentRuntimeService,
  type ResolvedNativeAgentConfig,
} from './native-agent-runtime.service.js';

function createTextModel(text: string): Model {
  return {
    async getResponse(): Promise<ModelResponse> {
      throw new Error('stream expected');
    },
    async *getStreamedResponse(): AsyncIterable<StreamEvent> {
      yield { type: 'output_text_delta', delta: text };
      yield {
        type: 'response_done',
        response: {
          id: 'resp_runtime_1',
          usage: new Usage({ inputTokens: 10, outputTokens: 5, totalTokens: 15 }),
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text }],
            },
          ],
        },
      };
    },
  };
}

function makeAgentConfig(overrides: Partial<ResolvedNativeAgentConfig> = {}): ResolvedNativeAgentConfig {
  return {
    agentId: 'agent_demo',
    name: '演示 Agent',
    description: '演示',
    systemPrompt: '你是演示 Agent。',
    modelConfigId: 'model_demo',
    skillIds: [],
    connectorIds: [],
    allowedToolNames: [],
    skills: [],
    status: 'published',
    version: 1,
    assetKind: 'user',
    hasToolAccess: false,
    ...overrides,
  };
}

describe('NativeAgentRuntimeService', () => {
  it('composes unified instructions with agent prompt, extra instructions, skills and tool section', () => {
    const runtime = new NativeAgentRuntimeService();
    const agent = makeAgentConfig({
      hasToolAccess: true,
      connectorIds: ['conn_office_tools'],
      allowedToolNames: ['analyze_spreadsheet', 'create_chart'],
      skills: [
        {
          id: 'skill_demo',
          name: '数据分析技能',
          version: '1.0.0',
          description: '真实分析表格',
          content: '先读取 inputs/ 再分析。',
          assetKind: 'system',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const instructions = runtime.composeInstructions(agent, {
      workspaceDir: '/tmp/ws_demo',
      extraInstructions: ['应用级角色说明'],
      structuredOutputHint: '请只输出 JSON。',
    });

    expect(instructions.indexOf('你是演示 Agent。')).toBeLessThan(
      instructions.indexOf('应用级角色说明'),
    );
    expect(instructions).toContain('【已授权业务技能】');
    expect(instructions).toContain('数据分析技能 (1.0.0)');
    expect(instructions).toContain('【工具与工作区】');
    expect(instructions).toContain('analyze_spreadsheet, create_chart');
    expect(instructions).toContain('/tmp/ws_demo');
    expect(instructions).toContain('请只输出 JSON。');

    const noTools = runtime.composeInstructions(
      makeAgentConfig({ connectorIds: ['conn_office_tools'], allowedToolNames: [] }),
      { workspaceDir: '/tmp/ws_demo' },
    );
    expect(noTools).not.toContain('【工具与工作区】');
  });

  it('materializes workspace inputs and lists real output files', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'native-runtime-ws-'));
    try {
      const workspaceDir = path.join(tmpDir, 'ws');
      await fs.mkdir(path.join(workspaceDir, 'inputs'), { recursive: true });
      await fs.mkdir(path.join(workspaceDir, 'outputs'), { recursive: true });
      const runtime = new NativeAgentRuntimeService();

      const written = await runtime.materializeWorkspaceInputs(workspaceDir, [
        { name: 'notes.txt', contentText: 'hello' },
        {
          name: 'data.bin',
          contentBase64: Buffer.from([1, 2, 3]).toString('base64'),
        },
      ]);
      expect(written).toEqual(['notes.txt', 'data.bin']);
      expect(await fs.readFile(path.join(workspaceDir, 'inputs', 'notes.txt'), 'utf8')).toBe(
        'hello',
      );

      await fs.writeFile(path.join(workspaceDir, 'outputs', 'report.md'), '# 报告', 'utf8');
      await fs.writeFile(path.join(workspaceDir, 'outputs', 'chart.png'), Buffer.from([9, 8]));
      const outputs = await runtime.listWorkspaceOutputs(workspaceDir);
      expect(outputs.map((o) => `${o.name}:${o.mimeType}`).sort()).toEqual([
        'chart.png:image/png',
        'report.md:text/markdown',
      ]);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('connects authorized MCP servers through shared executor and closes them after run', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'native-runtime-run-'));
    try {
      const connect = vi.fn(async () => undefined);
      const close = vi.fn(async () => undefined);
      const fakeServer = {
        name: 'fake-mcp',
        cacheToolsList: true,
        connect,
        close,
        listTools: async () => [],
        invalidateToolsCache: () => undefined,
      } as unknown as MCPServer;
      const createServersForAgent = vi.fn(async () => [fakeServer]);
      const fakeRegistry = {
        resolveWorkspaceDir: (namespace: string, id: string) =>
          path.join(tmpDir, namespace, id),
        createServersForAgent,
      } as unknown as NativeMcpConnectorRegistry;

      const runtime = new NativeAgentRuntimeService(
        undefined,
        new NativeModelAdapter(),
        new NativeAgentFactory(),
        new NativeCapabilityAssembler(),
        fakeRegistry,
      );
      const agent = makeAgentConfig({
        hasToolAccess: true,
        connectorIds: ['conn_office_tools'],
        allowedToolNames: ['create_chart'],
      });
      const workspaceDir = path.join(tmpDir, 'ws');
      await fs.mkdir(path.join(workspaceDir, 'outputs'), { recursive: true });

      const finalOutput = await runtime.runAgent({
        agent,
        model: {
          model: createTextModel('已完成任务'),
          modelName: 'mock-model',
          baseUrl: '',
          modelSettings: {},
        },
        instructions: '测试指令',
        workspaceDir,
        input: '请执行任务',
        maxTurns: 2,
        context: { STUDIO_AGENT_ID: agent.agentId },
        onToolStart: () => undefined,
        consume: async (stream) => {
          for await (const _event of stream) {
            // 消费全部流事件
          }
          await stream.completed;
          return stream.finalOutput;
        },
      });

      expect(finalOutput).toBe('已完成任务');
      expect(createServersForAgent).toHaveBeenCalledWith(
        expect.objectContaining({
          connectorIds: ['conn_office_tools'],
          allowedToolNames: ['create_chart'],
          workspaceDir,
          context: { STUDIO_AGENT_ID: 'agent_demo' },
          onToolStart: expect.any(Function),
        }),
      );
      expect(connect).toHaveBeenCalledTimes(1);
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('does not create MCP servers when agent has no authorized tools', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'native-runtime-notools-'));
    try {
      const createServersForAgent = vi.fn(async () => []);
      const fakeRegistry = {
        resolveWorkspaceDir: (namespace: string, id: string) =>
          path.join(tmpDir, namespace, id),
        createServersForAgent,
      } as unknown as NativeMcpConnectorRegistry;
      const runtime = new NativeAgentRuntimeService(
        undefined,
        new NativeModelAdapter(),
        new NativeAgentFactory(),
        new NativeCapabilityAssembler(),
        fakeRegistry,
      );

      await runtime.runAgent({
        agent: makeAgentConfig(),
        model: {
          model: createTextModel('无工具回复'),
          modelName: 'mock-model',
          baseUrl: '',
          modelSettings: {},
        },
        instructions: '测试指令',
        workspaceDir: path.join(tmpDir, 'ws'),
        input: '你好',
        maxTurns: 1,
        consume: async (stream) => {
          for await (const _event of stream) {
            // 消费全部流事件
          }
          await stream.completed;
          return stream.finalOutput;
        },
      });

      expect(createServersForAgent).not.toHaveBeenCalled();
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
