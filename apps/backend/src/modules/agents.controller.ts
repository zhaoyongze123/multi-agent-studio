import { Controller, Get, Inject } from '@nestjs/common';
import type pg from 'pg';
import { A2AAgentAdapter } from '../adapters/a2a-agent.adapter.js';
import type { StudioDb } from '../db/client.js';
import { agentRegistry } from '../db/schema.js';
import { STUDIO_DB, STUDIO_PG_POOL } from './studio.tokens.js';

@Controller('api')
export class AgentsController {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    @Inject(STUDIO_PG_POOL) private readonly pool: pg.Pool,
    private readonly a2aAdapter: A2AAgentAdapter,
  ) {}

  @Get('health')
  async health() {
    await this.pool.query('SELECT 1');
    return { ok: true, service: 'multi-agent-studio-backend', db: 'connected' };
  }

  @Get('agents')
  async listAgents() {
    try {
      const agents = await this.a2aAdapter.listAgents();
      for (const ag of agents) {
        await this.db
          .insert(agentRegistry)
          .values({
            agentId: ag.agentId,
            name: ag.name,
            description: ag.description,
            source: ag.source,
            capabilities: ag.capabilities,
            endpointUrl: ag.endpointUrl ?? null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: agentRegistry.agentId,
            set: {
              name: ag.name,
              description: ag.description,
              capabilities: ag.capabilities,
              endpointUrl: ag.endpointUrl ?? null,
              updatedAt: new Date(),
            },
          });
      }
      return { agents, source: 'live-a2a' };
    } catch (err) {
      console.error('[AgentsController.listAgents] live-a2a failed:', err);
      const cached = await this.db.select().from(agentRegistry);
      return { agents: cached, source: 'cached' };
    }
  }
}
