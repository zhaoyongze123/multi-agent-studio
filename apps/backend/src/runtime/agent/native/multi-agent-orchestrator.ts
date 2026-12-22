import { Injectable } from '@nestjs/common';
import { Agent, Runner, type Model, type Tool } from '@openai/agents-core';
import type { SandboxAgent } from '@openai/agents-core/sandbox';
import { NativeAgentFactory } from './agent-factory.js';
import { NativeModelAdapter } from './model-adapter.js';

export interface SubAgentToolBinding {
  agent: Agent<unknown, 'text'> | SandboxAgent<unknown, 'text'>;
  toolName: string;
  toolDescription: string;
  maxTurns?: number;
}

export interface OrchestrateAutonomousParams {
  coordinatorName: string;
  coordinatorInstructions: string;
  prompt: string;
  subAgents: readonly SubAgentToolBinding[];
  extraTools?: Tool<unknown>[];
  maxTurns?: number;
  signal?: AbortSignal;
  modelOverride?: Model;
}

@Injectable()
export class NativeMultiAgentOrchestrator {
  constructor(
    private readonly modelAdapter: NativeModelAdapter,
    private readonly agentFactory: NativeAgentFactory,
  ) {}

  async runAutonomous(params: OrchestrateAutonomousParams): Promise<{
    finalText: string;
    invokedTools: string[];
  }> {
    const resolved = params.modelOverride
      ? { model: params.modelOverride, modelSettings: {} }
      : this.modelAdapter.resolveModel();

    const subAgentTools: Tool<unknown>[] = params.subAgents.map((sub) =>
      sub.agent.asTool({
        toolName: sub.toolName,
        toolDescription: sub.toolDescription,
        runOptions: { maxTurns: sub.maxTurns ?? 6 },
      }) as unknown as Tool<unknown>,
    );

    const coordinator = this.agentFactory.createAgent({
      name: params.coordinatorName,
      instructions: params.coordinatorInstructions,
      model: resolved.model,
      modelSettings: resolved.modelSettings,
      tools: [...subAgentTools, ...(params.extraTools ?? [])],
    });

    const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });
    const result = await runner.run(coordinator, params.prompt, {
      maxTurns: params.maxTurns ?? 8,
      ...(params.signal ? { signal: params.signal } : {}),
    });

    const invokedTools: string[] = [];
    for (const item of result.newItems) {
      if (item.type === 'tool_call_item') {
        const raw = item.rawItem as { name?: unknown } | undefined;
        if (typeof raw?.name === 'string') {
          invokedTools.push(raw.name);
        }
      }
    }

    return {
      finalText: typeof result.finalOutput === 'string' ? result.finalOutput : '',
      invokedTools,
    };
  }
}
