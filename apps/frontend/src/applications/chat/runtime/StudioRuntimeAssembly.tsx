import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
  type AssistantRuntime,
  type ExternalStoreAdapter,
} from '@assistant-ui/react';
import type { ReactNode } from 'react';

/**
 * 唯一共享 Runtime 装配入口。
 * 正式 Chat 与 Sandbox Playground 只通过这里创建 ExternalStoreRuntime 并挂载
 * AssistantRuntimeProvider；两个场景各自提供领域 Adapter、后端 API/SSE 与独立消息数据，
 * 不共享可写会话状态。架构门禁禁止其他生产文件直接调用上述两个 API。
 */
export function useStudioExternalStoreRuntime<TMessage>(
  adapter: ExternalStoreAdapter<TMessage>,
): AssistantRuntime {
  return useExternalStoreRuntime<TMessage>(adapter);
}

export function StudioRuntimeProvider({
  runtime,
  children,
}: {
  runtime: AssistantRuntime;
  children: ReactNode;
}) {
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}
