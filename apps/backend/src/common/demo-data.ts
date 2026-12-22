import { ForbiddenException } from '@nestjs/common';
import { resolveAgentProviderMode } from '../adapters/provider-config.js';

/**
 * 演示数据治理守卫：演示预设、Sandbox 示例模型/Skill 仅允许在非生产且 Sandbox 隔离环境显式导入。
 * 生产环境（NODE_ENV=production）与 Workbench 正式模式一律拒绝，防止 Seed/Demo 污染真实业务库。
 */
export function isDemoDataAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV === 'production') return false;
  return resolveAgentProviderMode(env) === 'sandbox';
}

export function assertDemoDataAllowed(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === 'production') {
    throw new ForbiddenException('生产环境禁止导入演示数据');
  }
  if (resolveAgentProviderMode(env) !== 'sandbox') {
    throw new ForbiddenException(
      '仅 Sandbox 隔离环境允许显式导入演示数据，请设置 AGENT_PROVIDER=sandbox',
    );
  }
}
