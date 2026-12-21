import { ForbiddenException } from '@nestjs/common';
import {
  buildProviderCapabilities,
  DEFAULT_ALLOWED_API_KEY_ENV_REFS,
  type AgentProviderMode,
  type ProviderCapabilitiesDto,
} from '@studio/agent-protocol';

/**
 * 解析当前服务端 Agent Provider 运行模式。
 *
 * 强制隔离规则：
 * - 显式指定 `AGENT_PROVIDER=workbench` 时，永远返回 `'workbench'`，禁止任何自动回退到 Sandbox。
 * - `NODE_ENV=production` 时默认 `'workbench'`，除非显式声明 `AGENT_PROVIDER=sandbox`（仅用于独立预发/沙箱环境）。
 * - 本地开发未配置 `AGENT_PROVIDER` 且显式设置了 `SANDBOX_SERVICE_URL` 或 `A2A_TEST_SERVICE_URL` 时默认 `'sandbox'`，否则 `'workbench'`。
 */
export function resolveAgentProviderMode(
  env: NodeJS.ProcessEnv = process.env,
): AgentProviderMode {
  const explicit = env.AGENT_PROVIDER?.trim().toLowerCase();
  if (explicit === 'workbench') return 'workbench';
  if (explicit === 'sandbox') return 'sandbox';
  if (env.NODE_ENV === 'production') return 'workbench';
  if (env.SANDBOX_SERVICE_URL?.trim() || env.A2A_TEST_SERVICE_URL?.trim()) {
    return 'sandbox';
  }
  return 'workbench';
}

export function resolveAllowedApiKeyEnvRefs(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const raw = env.SANDBOX_ALLOWED_API_KEY_ENV_REFS?.trim();
  if (!raw) return [...DEFAULT_ALLOWED_API_KEY_ENV_REFS];
  const parsed = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Z][A-Z0-9_]{2,63}$/.test(s));
  return parsed.length > 0 ? parsed : [...DEFAULT_ALLOWED_API_KEY_ENV_REFS];
}

export function getProviderCapabilities(
  env: NodeJS.ProcessEnv = process.env,
  options?: { workbenchReady?: boolean },
): ProviderCapabilitiesDto {
  return buildProviderCapabilities(
    resolveAgentProviderMode(env),
    resolveAllowedApiKeyEnvRefs(env),
    options,
  );
}

export function assertSandboxProviderEnabled(env: NodeJS.ProcessEnv = process.env): void {
  const mode = resolveAgentProviderMode(env);
  if (mode !== 'sandbox') {
    throw new ForbiddenException(
      'Agent Sandbox 管理与调试接口在当前 Provider 模式（workbench）下已禁用',
    );
  }
}

export function resolveSandboxServiceBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  assertSandboxProviderEnabled(env);
  const url = (env.SANDBOX_SERVICE_URL || env.A2A_TEST_SERVICE_URL || 'http://127.0.0.1:4100')
    .trim()
    .replace(/\/+$/, '');
  return url;
}
