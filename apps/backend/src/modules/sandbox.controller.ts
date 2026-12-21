import {
  All,
  BadGatewayException,
  Controller,
  HttpException,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  assertSandboxProviderEnabled,
  resolveSandboxServiceBaseUrl,
} from '../adapters/provider-config.js';
import { RequireRoles } from '../common/roles.decorator.js';

/**
 * 独立 Agent Sandbox 服务端网关代理：
 * - 当 `AGENT_PROVIDER=workbench` 时，服务端直接返回 403，彻底禁用 Sandbox 管理与调试接口。
 * - 当 `AGENT_PROVIDER=sandbox` 时，仅允许 designer/admin 转发至独立部署的 Sandbox 服务。
 * - 生产后端绝不存储或维护第二套 Sandbox 配置状态，保持单一数据源在独立 Sandbox 服务中。
 */
@Controller('api/sandbox')
export class SandboxController {
  @All('*path')
  @RequireRoles('designer', 'admin')
  async proxySandbox(@Req() req: Request, @Res() res: Response): Promise<void> {
    assertSandboxProviderEnabled();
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

    const method = req.method.toUpperCase();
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
