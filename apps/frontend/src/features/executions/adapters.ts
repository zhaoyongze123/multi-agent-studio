import { getFocusedNodeId, type ExecutionFocus } from '@/stores/runtime-store';

export interface FocusContext {
  selectedNodeId: string | null;
  focusedAttempt: number | undefined;
  focusedInvocationId: string | undefined;
}

/**
 * 从画布执行焦点提取当前选中节点及 attempt/invocation 定位信息，
 * 供实时监控与历史回放的节点检查器共用，避免两页各自推导产生偏差。
 */
export function deriveFocusContext(focus: ExecutionFocus | null): FocusContext {
  const target = focus?.target;
  return {
    selectedNodeId: getFocusedNodeId(focus),
    focusedAttempt:
      target?.kind === 'node' || target?.kind === 'activity' ? target.attempt : undefined,
    focusedInvocationId:
      target?.kind === 'node'
        ? target.invocationId
        : target?.kind === 'activity'
          ? target.id
          : undefined,
  };
}
