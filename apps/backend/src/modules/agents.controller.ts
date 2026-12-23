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
import { and, eq, notInArray } from 'drizzle-orm';
import type pg from 'pg';
import { z } from 'zod';
import type { AgentDescriptor, SandboxAgentConfigDto } from '@studio/agent-protocol';
import { A2AAgentAdapter } from '../adapters/a2a-agent.adapter.js';
import {
  assertSandboxProviderEnabled,
  getProviderCapabilities,
  resolveAgentProviderMode,
} from '../adapters/provider-config.js';
import { WorkbenchAgentAdapter } from '../adapters/workbench-agent.adapter.js';
import { WorkbenchPlatformClient } from '../adapters/workbench-platform.client.js';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import { agentRegistry, sessionBindings } from '../db/schema.js';
import { STUDIO_DB, STUDIO_PG_POOL } from './studio.tokens.js';

const CreateLlmAgentSchema = z.object({
  agentId: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/, 'agentId 仅允许 2-64 位字母、数字、下划线或连字符'),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  baseUrl: z.string().trim().url().optional().or(z.literal('')),
  apiKey: z.string().trim().max(500).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  systemPrompt: z.string().max(16000).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(1).max(16384).optional(),
  skills: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
});

const CreateNativeAgentSchema = z.object({
  agentId: z.string().trim().regex(/^[a-zA-Z0-9_-]{2,64}$/),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).default(''),
  provider: z.enum(['native', 'workbench', 'a2a']).default('native'),
  modelId: z.string().trim().min(1).max(120).optional(),
  systemPrompt: z.string().max(16000).optional(),
  skills: z.array(z.string().trim().min(1).max(64)).max(32).optional(),
  sandboxConfig: z.record(z.string(), z.unknown()).optional(),
  capabilities: z.array(z.string()).default(['filesystem', 'shell']),
});

@Controller('api')
export class AgentsController {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    @Inject(STUDIO_PG_POOL) private readonly pool: pg.Pool,
    private readonly a2aAdapter: A2AAgentAdapter,
    private readonly workbenchAdapter: WorkbenchAgentAdapter,
    private readonly workbenchPlatformClient: WorkbenchPlatformClient,
  ) {}

  @Get('health')
  async health() {
    await this.pool.query('SELECT 1');
    return { ok: true, service: 'multi-agent-studio-backend', db: 'connected' };
  }

  @Get('system/status')
  async systemStatus() {
    const providerMode = resolveAgentProviderMode();
    const wbStatus = this.workbenchPlatformClient.getStatus();
    const workbenchStatus: 'connected' | 'degraded' | 'pending' = !wbStatus.configured
      ? 'pending'
      : wbStatus.hasCredentials && wbStatus.catalogCount > 0
        ? 'connected'
        : 'degraded';
    const providerCapabilities = getProviderCapabilities(process.env, {
      workbenchReady: workbenchStatus === 'connected',
    });

    let dbStatus: 'connected' | 'disconnected' = 'connected';
    let dbDetail = 'PostgreSQL 连接正常';
    try {
      await this.pool.query('SELECT 1');
    } catch (err) {
      dbStatus = 'disconnected';
      dbDetail = err instanceof Error ? err.message : '数据库连接失败';
    }

    let a2aStatus: 'connected' | 'degraded' | 'disconnected' = 'disconnected';
    let a2aDetail = '当前处于 Workbench 正式模式，已隔离禁用 Sandbox 服务';
    let a2aAgentCount = 0;

    if (providerMode === 'sandbox') {
      a2aStatus = 'connected';
      try {
        const agents = await this.a2aAdapter.listAgents();
        a2aAgentCount = agents.length;
        if (agents.length === 0) {
          a2aStatus = 'degraded';
          a2aDetail = 'Agent Sandbox 已连通但当前无已启用 Agent';
        } else {
          a2aDetail = `已通过 Agent Sandbox 发现 ${agents.length} 个可用 Agent`;
        }
      } catch (err) {
        a2aStatus = 'disconnected';
        a2aDetail = err instanceof Error ? err.message : 'Agent Sandbox 服务不可达';
      }
    }

    return {
      checkedAt: new Date().toISOString(),
      providerCapabilities,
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
        status: workbenchStatus,
        origin: wbStatus.origin,
        agentCount: wbStatus.catalogCount,
        detail: wbStatus.detail,
      },
    };
  }

  @Get('agents')
  async listAgents() {
    const providerMode = resolveAgentProviderMode();
    if (providerMode === 'workbench') {
      // 生产 Workbench 模式：绝不静默回退到 Sandbox / 测试服务
      try {
        const agents = await this.workbenchAdapter.listAgents();
        return { agents, source: 'workbench', provider: 'workbench' };
      } catch (err) {
        const cached = await this.db
          .select()
          .from(agentRegistry)
          .where(eq(agentRegistry.source, 'workbench'));
        return {
          agents: cached,
          source: 'workbench-pending',
          provider: 'workbench',
          detail: err instanceof Error ? err.message : 'Workbench Agent discovery API pending',
        };
      }
    }

    try {
      const enableA2aTestDiscovery = process.env.ENABLE_A2A_TEST_DISCOVERY === 'true';
      let agents: AgentDescriptor[] = [];
      if (enableA2aTestDiscovery) {
        agents = await this.a2aAdapter.listAgents();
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
        const liveIds = agents.map((ag) => ag.agentId);
        if (liveIds.length > 0) {
          await this.db
            .delete(agentRegistry)
            .where(
              and(
                eq(agentRegistry.source, 'a2a-test'),
                notInArray(agentRegistry.agentId, liveIds),
              ),
            );
        } else {
          await this.db.delete(agentRegistry).where(eq(agentRegistry.source, 'a2a-test'));
        }
      } else {
        await this.db.delete(agentRegistry).where(eq(agentRegistry.source, 'a2a-test'));
      }
      // 合并 Sandbox 中已发布的 Native Agent（含 System Assets），使 Agent 目录 / Studio / 工作流共享同一目录
      const nativeRows = await this.db
        .select()
        .from(agentRegistry)
        .where(and(eq(agentRegistry.source, 'native'), eq(agentRegistry.status, 'published')));
      const nativeAgents: AgentDescriptor[] = nativeRows.map((row) => {
        const cfg = (row.sandboxConfigJson ?? {}) as Partial<SandboxAgentConfigDto>;
        const model = cfg.modelConfigId ?? row.modelId ?? undefined;
        return {
          agentId: row.agentId,
          name: row.name,
          ...(cfg.summary ? { summary: cfg.summary } : {}),
          description: row.description,
          avatar: cfg.avatar ?? null,
          ...(cfg.category ? { category: cfg.category } : {}),
          ...(cfg.tags?.length ? { tags: cfg.tags } : {}),
          status: (row.status as AgentDescriptor['status']) ?? 'published',
          version: row.version ?? null,
          updatedAt: row.updatedAt?.toISOString?.(),
          source: 'native',
          capabilities: Array.isArray(row.capabilities) ? (row.capabilities as string[]) : [],
          streaming: true,
          ...(model ? { model } : {}),
          ...(row.systemPrompt ? { systemPrompt: row.systemPrompt } : {}),
        };
      });
      return {
        agents: [...agents, ...nativeAgents],
        source: 'live-sandbox',
        provider: 'sandbox',
      };
    } catch (err) {
      console.error('[AgentsController.listAgents] live-sandbox failed:', err);
      const cached = await this.db.select().from(agentRegistry);
      return { agents: cached, source: 'cached', provider: 'sandbox' };
    }
  }

  @Post('agents/llm')
  @RequireRoles('designer', 'admin')
  async createLlmAgent(@Body() rawBody: unknown) {
    assertSandboxProviderEnabled();
    const parsed = CreateLlmAgentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid LLM agent payload',
        issues: parsed.error.issues,
      });
    }
    const body = parsed.data;

    let agent: Awaited<ReturnType<A2AAgentAdapter['registerLlmAgent']>>;
    try {
      agent = await this.a2aAdapter.registerLlmAgent({
        ...body,
        ...(body.baseUrl ? { baseUrl: body.baseUrl } : { baseUrl: undefined }),
      });
    } catch (err) {
      console.error('[AgentsController.createLlmAgent] register failed:', err);
      throw new BadGatewayException(
        `Failed to register LLM agent: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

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
    assertSandboxProviderEnabled();
    try {
      await this.a2aAdapter.deleteLlmAgent(agentId);
    } catch (err) {
      throw new BadGatewayException(
        `Failed to delete LLM agent: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    await this.db.delete(agentRegistry).where(eq(agentRegistry.agentId, agentId));
    await this.db.delete(sessionBindings).where(eq(sessionBindings.agentId, agentId));
    return { ok: true, deletedId: agentId };
  }

  @Post('agents/native')
  @RequireRoles('designer', 'admin')
  async upsertNativeAgent(@Body() rawBody: unknown) {
    const parsed = CreateNativeAgentSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid Native agent definition',
        issues: parsed.error.issues,
      });
    }
    const body = parsed.data;
    const now = new Date();
    await this.db
      .insert(agentRegistry)
      .values({
        agentId: body.agentId,
        name: body.name,
        description: body.description,
        source: body.provider === 'native' ? 'native' : body.provider,
        provider: body.provider,
        modelId: body.modelId ?? null,
        systemPrompt: body.systemPrompt ?? null,
        sandboxConfigJson: body.sandboxConfig ?? null,
        skillsJson: body.skills ?? [],
        status: 'published',
        version: 1,
        capabilities: body.capabilities,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: agentRegistry.agentId,
        set: {
          name: body.name,
          description: body.description,
          source: body.provider === 'native' ? 'native' : body.provider,
          provider: body.provider,
          modelId: body.modelId ?? null,
          systemPrompt: body.systemPrompt ?? null,
          sandboxConfigJson: body.sandboxConfig ?? null,
          skillsJson: body.skills ?? [],
          capabilities: body.capabilities,
          updatedAt: now,
        },
      });
    return { ok: true, agentId: body.agentId, provider: body.provider };
  }

  @Delete('agents/native/:agentId')
  @RequireRoles('designer', 'admin')
  async deleteNativeAgent(@Param('agentId') agentId: string) {
    await this.db.delete(agentRegistry).where(eq(agentRegistry.agentId, agentId));
    await this.db.delete(sessionBindings).where(eq(sessionBindings.agentId, agentId));
    return { ok: true, deletedId: agentId };
  }
}
