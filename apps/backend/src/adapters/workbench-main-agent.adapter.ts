import { Injectable, NotImplementedException } from '@nestjs/common';
import type {
  MainAgentAdapter,
  MainAgentStreamEvent,
  MainAgentToolExecutor,
  MainAgentTurnRequest,
  MainAgentTurnResult,
} from '@studio/agent-protocol';

/**
 * Workbench 平台主 Agent 官方适配器骨架（ADR 0007）。
 *
 * 依据对 @basilos-ai/workbench-sdk (beta.7 & beta.9) 的源码审计（见 docs/contracts/workbench-platform-gaps.md）：
 * 平台尚未证实主 Agent 动态工具注册/回调、无浏览器请求头下的异步结果回注与细粒度对话 SSE 流协议。
 * 在平台 SDK 开放并核验前，严禁编造或模拟未开放的 Workbench 接口。
 */
@Injectable()
export class WorkbenchMainAgentAdapter implements MainAgentAdapter {
  readonly source = 'workbench' as const;

  async runTurn(
    _request: MainAgentTurnRequest,
    _toolExecutor: MainAgentToolExecutor,
    _onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    _signal?: AbortSignal,
  ): Promise<MainAgentTurnResult> {
    throw new NotImplementedException(
      'Workbench Main Agent dynamic tool registration, async resume, and streaming APIs are pending platform release (see docs/contracts/workbench-platform-gaps.md).',
    );
  }
}
