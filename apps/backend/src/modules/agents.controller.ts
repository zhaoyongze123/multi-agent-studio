import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { A2AAgentAdapter } from '../adapters/a2a-agent.adapter.js';
import { RequireRoles } from '../common/roles.decorator.js';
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

  @Get('system/status')
  async systemStatus() {
    let dbStatus: 'connected' | 'disconnected' = 'connected';
    let dbDetail = 'PostgreSQL 连接正常';
    try {
      await this.pool.query('SELECT 1');
    } catch (err) {
      dbStatus = 'disconnected';
      dbDetail = err instanceof Error ? err.message : '数据库连接失败';
    }

    let a2aStatus: 'connected' | 'degraded' | 'disconnected' = 'connected';
    let a2aDetail: string;
    let a2aAgentCount = 0;
    try {
      const agents = await this.a2aAdapter.listAgents();
      a2aAgentCount = agents.length;
      a2aDetail = `已发现 ${agents.length} 个可用 Agent`;
    } catch (err) {
      a2aStatus = 'disconnected';
      a2aDetail = err instanceof Error ? err.message : 'A2A 服务不可达';
    }

    return {
      checkedAt: new Date().toISOString(),
      database: {
        status: dbStatus,
        detail: dbDetail,
      },
      workflowEngine: {
        status: dbStatus === 'connected' ? 'connected' : 'degraded',
        name: 'DBOS Transact + PostgreSQL',
        detail: dbStatus === 'connected' ? '持久化检查点与队列已就绪' : '依赖数据库未就绪',
      },
      a2aAdapter: {
        status: a2aStatus,
        agentCount: a2aAgentCount,
        detail: a2aDetail,
      },
      workbenchAdapter: {
        status: 'pending' as const,
        detail: '等待平台开放指定 Agent 调用与后台委托接口',
      },
    };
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

  @Post('agents/llm')
  @RequireRoles('designer', 'admin')
  async createLlmAgent(
    @Body()
    body: {
      agentId?: string;
      name?: string;
      description?: string;
      baseUrl?: string;
      apiKey?: string;
      model?: string;
      systemPrompt?: string;
      temperature?: number;
      maxTokens?: number;
      skills?: string[];
    },
  ) {
    if (!body?.agentId || !body?.name) {
      throw new BadRequestException('agentId and name are required');
    }

    let agent: Awaited<ReturnType<A2AAgentAdapter['registerLlmAgent']>>;
    try {
      agent = await this.a2aAdapter.registerLlmAgent(body);
    } catch (err) {
      throw new BadGatewayException(
        `Failed to register LLM agent: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    // Persist metadata only (never persist apiKey)
    await this.db
      .insert(agentRegistry)
      .values({
        agentId: agent.agentId,
        name: agent.name,
        description: agent.description,
        source: agent.source || 'a2a-test',
        capabilities: agent.capabilities ?? [],
        endpointUrl: agent.endpointUrl,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: agentRegistry.agentId,
        set: {
          name: agent.name,
          description: agent.description,
          capabilities: agent.capabilities ?? [],
          endpointUrl: agent.endpointUrl,
          updatedAt: new Date(),
        },
      });

    return { ok: true, agent };
  }

  @Delete('agents/llm/:agentId')
  @RequireRoles('designer', 'admin')
  async deleteLlmAgent(@Param('agentId') agentId: string) {
    try {
      await this.a2aAdapter.deleteLlmAgent(agentId);
    } catch (err) {
      throw new BadGatewayException(
        `Failed to delete LLM agent: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    await this.db.delete(agentRegistry).where(eq(agentRegistry.agentId, agentId));
    return { ok: true, deletedId: agentId };
  }
}
