import { Injectable, NotImplementedException } from '@nestjs/common';
import type {
  AgentAdapter,
  AgentDescriptor,
  AgentInvocationRequest,
  AgentInvocationResult,
  AgentStreamEvent,
} from '@studio/agent-protocol';

/**
 * Workbench 平台官方 Agent 适配器骨架。
 *
 * 依据对 @basilos-ai/workbench-sdk (beta.7 & beta.9) 的源码审计：
 * 平台尚未开放 Agent 目录发现、指定 Agent 执行、后台无人值守用户委托与 SSE 流式事件接口。
 * 详情见 docs/contracts/workbench-platform-gaps.md。
 */
@Injectable()
export class WorkbenchAgentAdapter implements AgentAdapter {
  readonly source = 'workbench' as const;

  async listAgents(): Promise<AgentDescriptor[]> {
    throw new NotImplementedException(
      'Workbench Agent discovery API is not yet exposed in @basilos-ai/workbench-sdk.',
    );
  }

  async invoke(
    _request: AgentInvocationRequest,
    _onEvent?: (event: AgentStreamEvent) => Promise<void> | void,
  ): Promise<AgentInvocationResult> {
    throw new NotImplementedException(
      'Workbench targeted Agent execution and background delegation APIs are pending platform release.',
    );
  }
}
