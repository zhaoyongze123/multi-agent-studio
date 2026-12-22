import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type {
  AgentAdapter,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';
import { A2AAgentAdapter } from '../../adapters/a2a-agent.adapter.js';
import { resolveAgentProviderMode } from '../../adapters/provider-config.js';
import { WorkbenchAgentAdapter } from '../../adapters/workbench-agent.adapter.js';
import type { StudioDb } from '../../db/client.js';
import { agentRegistry } from '../../db/schema.js';
import { STUDIO_DB } from '../../modules/studio.tokens.js';
import { NativeAgentProvider } from './native/native-agent.provider.js';

@Injectable()
export class AgentProviderRouter implements AgentAdapter {
  readonly source = 'native' as const;

  constructor(
    private readonly nativeProvider: NativeAgentProvider,
    private readonly workbenchAdapter: WorkbenchAgentAdapter,
    private readonly a2aAdapter: A2AAgentAdapter,
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() private readonly forceA2aTestMode = false,
  ) {}

  async resolveAdapterForAgent(agentId: string): Promise<AgentAdapter> {
    if (this.forceA2aTestMode || process.env.DISABLE_LLM_BUSINESS_AGENTS === 'true') {
      return resolveAgentProviderMode() === 'workbench'
        ? this.workbenchAdapter
        : this.a2aAdapter;
    }

    if (this.db) {
      const [row] = await this.db
        .select({
          provider: agentRegistry.provider,
          source: agentRegistry.source,
        })
        .from(agentRegistry)
        .where(eq(agentRegistry.agentId, agentId))
        .limit(1);

      const effective = row?.provider ?? row?.source;
      if (effective === 'native') return this.nativeProvider;
      if (effective === 'workbench') return this.workbenchAdapter;
      if (effective === 'a2a' || effective === 'a2a-test') return this.a2aAdapter;
    }

    if (resolveAgentProviderMode() === 'workbench') {
      return this.workbenchAdapter;
    }
    return process.env.NATIVE_AGENT_RUNTIME === 'false'
      ? this.a2aAdapter
      : this.nativeProvider;
  }

  async listAgents(): Promise<AgentDescriptor[]> {
    const [nativeList, wbList] = await Promise.all([
      this.nativeProvider.listAgents(),
      this.workbenchAdapter.listAgents().catch(() => []),
    ]);
    return [...nativeList, ...wbList];
  }

  async invoke(
    request: AgentInvocationRequest,
    onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult> {
    const adapter = await this.resolveAdapterForAgent(request.agentId);
    return adapter.invoke(request, onEvent);
  }

  async cancelRunTasks(runId: string): Promise<void> {
    await Promise.allSettled([
      this.nativeProvider.cancelRunTasks(runId),
      this.workbenchAdapter.cancelRunTasks(runId),
      this.a2aAdapter.cancelRunTasks(runId),
    ]);
  }
}
