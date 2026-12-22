import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { and, eq, ne } from 'drizzle-orm';
import { assertSandboxProviderEnabled } from '../adapters/provider-config.js';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import { applications, workflows } from '../db/schema.js';
import { SandboxService } from './sandbox.service.js';
import { STUDIO_DB } from './studio.tokens.js';

interface WorkflowNodeLike {
  id?: string;
  type?: string;
  config?: {
    agentRef?: { workbenchAgentId?: string };
    supervisorAgentRef?: { workbenchAgentId?: string };
    memberAgents?: Array<{ agentRef?: { workbenchAgentId?: string } }>;
  };
}

function collectAgentRefsFromDsl(dsl: unknown): Set<string> {
  const refs = new Set<string>();
  const nodes = (dsl as { nodes?: WorkflowNodeLike[] } | null)?.nodes;
  if (!Array.isArray(nodes)) return refs;
  for (const node of nodes) {
    const cfg = node?.config;
    if (!cfg) continue;
    if (cfg.agentRef?.workbenchAgentId) refs.add(cfg.agentRef.workbenchAgentId);
    if (cfg.supervisorAgentRef?.workbenchAgentId) {
      refs.add(cfg.supervisorAgentRef.workbenchAgentId);
    }
    for (const member of cfg.memberAgents ?? []) {
      if (member?.agentRef?.workbenchAgentId) refs.add(member.agentRef.workbenchAgentId);
    }
  }
  return refs;
}

/**
 * 原生 Agent Sandbox 服务端控制器（PostgreSQL + Native Agent Runtime）：
 * - 当 `AGENT_PROVIDER=workbench` 时，服务端直接返回 403，彻底禁用 Sandbox 管理与调试接口。
 * - 当 `AGENT_PROVIDER=sandbox` 时，仅允许 designer/admin 操作存储在 PostgreSQL 中的配置与会话。
 */
@Controller('api/sandbox')
@RequireRoles('designer', 'admin')
export class SandboxController {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly sandboxService: SandboxService,
  ) {}

  private async assertAgentNotReferenced(agentId: string, action: string): Promise<void> {
    const [wfRows, appRows] = await Promise.all([
      this.db
        .select({ id: workflows.id, name: workflows.name, draftDsl: workflows.draftDsl })
        .from(workflows)
        .where(ne(workflows.status, 'archived')),
      this.db
        .select({ id: applications.id, name: applications.name })
        .from(applications)
        .where(and(eq(applications.mainAgentId, agentId), ne(applications.status, 'archived'))),
    ]);
    const referencedWorkflows = wfRows
      .filter((wf) => collectAgentRefsFromDsl(wf.draftDsl).has(agentId))
      .map((wf) => wf.name);
    const references: string[] = [
      ...referencedWorkflows.map((n) => `工作流「${n}」`),
      ...appRows.map((a) => `应用「${a.name}」主 Agent`),
    ];
    if (references.length > 0) {
      throw new ConflictException({
        message: `Agent ${agentId} 仍被引用，无法${action}：${references.join('、')}`,
        code: 'AGENT_IN_USE',
        references,
      });
    }
  }

  // --- Models ---
  @Get('models')
  async listModels() {
    assertSandboxProviderEnabled();
    return this.sandboxService.listModels();
  }

  @Post('models')
  async createModel(@Body() body: unknown) {
    assertSandboxProviderEnabled();
    const model = await this.sandboxService.createModel(body);
    return { model };
  }

  @Patch('models/:id')
  async updateModel(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const model = await this.sandboxService.updateModel(id, body);
    return { model };
  }

  @Delete('models/:id')
  async deleteModel(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    return this.sandboxService.deleteModel(id);
  }

  // --- Skills ---
  @Get('skills')
  async listSkills() {
    assertSandboxProviderEnabled();
    const skills = await this.sandboxService.listSkills();
    return { skills };
  }

  @Post('skills')
  async createSkill(@Body() body: unknown) {
    assertSandboxProviderEnabled();
    const skill = await this.sandboxService.createSkill(body);
    return { skill };
  }

  @Patch('skills/:id')
  async updateSkill(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const skill = await this.sandboxService.updateSkill(id, body);
    return { skill };
  }

  @Delete('skills/:id')
  async deleteSkill(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    return this.sandboxService.deleteSkill(id);
  }

  // --- Connectors（真实 MCP Server 发现与用户 Connector 配置） ---
  @Get('connectors')
  async listConnectors() {
    assertSandboxProviderEnabled();
    return { connectors: await this.sandboxService.listConnectors() };
  }

  @Post('connectors')
  @RequireRoles('admin')
  async createConnector(@Body() body: unknown) {
    assertSandboxProviderEnabled();
    const connector = await this.sandboxService.createConnector(body);
    return { connector };
  }

  @Put('connectors/:id')
  @RequireRoles('admin')
  async updateConnector(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const connector = await this.sandboxService.updateConnector(id, body);
    return { connector };
  }

  @Delete('connectors/:id')
  @RequireRoles('admin')
  async deleteConnector(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    return this.sandboxService.deleteConnector(id);
  }

  // --- Agents ---
  @Get('agents')
  async listAgents() {
    assertSandboxProviderEnabled();
    const agents = await this.sandboxService.listAgents();
    return { agents };
  }

  @Get('agents/:id')
  async getAgent(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.getAgent(id);
    return { agent };
  }

  @Post('agents')
  async createAgent(@Body() body: unknown) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.createAgent(body);
    return { agent };
  }

  @Patch('agents/:id')
  async patchAgent(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.updateAgent(id, body);
    return { agent };
  }

  @Put('agents/:id')
  async putAgent(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.updateAgent(id, body);
    return { agent };
  }

  @Post('agents/:id/publish')
  @HttpCode(200)
  async publishAgent(@Param('id') id: string, @Body() body: unknown) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.publishAgent(id, body);
    return { agent };
  }

  @Post('agents/:id/disable')
  @HttpCode(200)
  async disableAgent(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    await this.assertAgentNotReferenced(id, '停用');
    const agent = await this.sandboxService.setAgentLifecycle(id, 'disable');
    return { agent };
  }

  @Post('agents/:id/archive')
  @HttpCode(200)
  async archiveAgent(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    await this.assertAgentNotReferenced(id, '归档');
    const agent = await this.sandboxService.setAgentLifecycle(id, 'archive');
    return { agent };
  }

  @Post('agents/:id/restore')
  @HttpCode(200)
  async restoreAgent(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    const agent = await this.sandboxService.setAgentLifecycle(id, 'restore');
    return { agent };
  }

  @Delete('agents/:id')
  async deleteAgent(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    await this.assertAgentNotReferenced(id, '删除');
    return this.sandboxService.deleteAgent(id);
  }

  // --- Playground ---
  @Get('playground/sessions')
  async listSessions() {
    assertSandboxProviderEnabled();
    const sessions = await this.sandboxService.listSessions();
    return { sessions };
  }

  @Post('playground/sessions')
  async createSession(@Body() body: { agentId?: unknown }) {
    assertSandboxProviderEnabled();
    const agentId = typeof body?.agentId === 'string' ? body.agentId.trim() : '';
    const session = await this.sandboxService.createSession(agentId);
    return { session };
  }

  @Get('playground/sessions/:id')
  async getSession(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    const session = await this.sandboxService.getSession(id);
    return { session };
  }

  @Delete('playground/sessions/:id')
  async deleteSession(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    return this.sandboxService.deleteSession(id);
  }

  @Post('playground/sessions/:id/cancel')
  @HttpCode(200)
  async cancelSession(@Param('id') id: string) {
    assertSandboxProviderEnabled();
    return this.sandboxService.cancelSession(id);
  }

  @Post('playground/sessions/:id/messages')
  @HttpCode(200)
  async sendMessage(@Param('id') id: string, @Body() body: { content?: unknown }) {
    assertSandboxProviderEnabled();
    return this.sandboxService.sendPlaygroundMessage(id, body?.content);
  }
}
