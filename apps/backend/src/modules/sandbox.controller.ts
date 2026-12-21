import {
  All,
  BadGatewayException,
  ConflictException,
  Controller,
  HttpException,
  Inject,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { and, eq, ne } from 'drizzle-orm';
import {
  assertSandboxProviderEnabled,
  resolveSandboxServiceBaseUrl,
} from '../adapters/provider-config.js';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import { applications, workflows } from '../db/schema.js';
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
 * 独立 Agent Sandbox 服务端网关代理：
 * - 当 `AGENT_PROVIDER=workbench` 时，服务端直接返回 403，彻底禁用 Sandbox 管理与调试接口。
 * - 当 `AGENT_PROVIDER=sandbox` 时，仅允许 designer/admin 转发至独立部署的 Sandbox 服务。
 * - 生产后端绝不存储或维护第二套 Sandbox 配置状态，保持单一数据源在独立 Sandbox 服务中。
 */
@Controller('api/sandbox')
export class SandboxController {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  /**
   * 停用/归档/删除前检查 Studio 侧引用（未归档工作流草稿与未归档应用主 Agent），
   * 被引用时返回 409 冲突保护，避免线上工作流或应用出现悬空引用。
   */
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

  @All('*path')
  @RequireRoles('designer', 'admin')
  async proxySandbox(@Req() req: Request, @Res() res: Response): Promise<void> {
    assertSandboxProviderEnabled();
    const method = req.method.toUpperCase();
    const lifecycleMatch =
      /^\/api\/sandbox\/agents\/([^/]+)\/(disable|archive)$/.exec(req.originalUrl.split('?')[0] ?? '');
    const deleteMatch = /^\/api\/sandbox\/agents\/([^/]+)$/.exec(req.originalUrl.split('?')[0] ?? '');
    if (lifecycleMatch && method === 'POST') {
      await this.assertAgentNotReferenced(
        decodeURIComponent(lifecycleMatch[1]!),
        lifecycleMatch[2] === 'disable' ? '停用' : '归档',
      );
    } else if (deleteMatch && method === 'DELETE') {
      await this.assertAgentNotReferenced(decodeURIComponent(deleteMatch[1]!), '删除');
    }
    const baseUrl = resolveSandboxServiceBaseUrl();
    const suffix = req.originalUrl.replace(/^\/api\/sandbox/, '/sandbox');
    const targetUrl = `${baseUrl}${suffix}`;

    const headers: Record<string, string> = {};
    if (typeof req.headers['content-type'] === 'string') {
      headers['content-type'] = req.headers['content-type'];
    }
    const token = process.env.AGENT_TEST_SERVICE_TOKEN?.trim();
    if (token) {
      headers['x-internal-service-token'] = token;
    }

    const hasBody = method !== 'GET' && method !== 'HEAD';
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(targetUrl, {
        method,
        headers,
        body: hasBody && req.body !== undefined ? JSON.stringify(req.body) : undefined,
      });
    } catch (err) {
      throw new BadGatewayException(
        `Sandbox service unreachable: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const contentType = upstream.headers.get('content-type') ?? 'application/json';
    if (contentType.includes('text/event-stream') && upstream.body) {
      res.status(upstream.status);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      const reader = upstream.body.getReader();
      req.on('close', () => {
        void reader.cancel();
      });
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(Buffer.from(value));
        }
      } finally {
        res.end();
      }
      return;
    }

    const text = await upstream.text();
    if (!upstream.ok) {
      let payload: unknown = text;
      try {
        payload = JSON.parse(text);
      } catch {
        // Keep raw text payload
      }
      throw new HttpException(payload as string | Record<string, unknown>, upstream.status);
    }
    res.status(upstream.status).type(contentType).send(text);
  }
}
