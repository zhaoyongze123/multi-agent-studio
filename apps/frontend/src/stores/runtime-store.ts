import { createContext, createElement, useContext, useEffect, useRef, type ReactNode } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';

export type CanvasMode = 'design' | 'live' | 'replay';

export type ExecutionFocusTarget =
  | { kind: 'node'; id: string; attempt?: number; invocationId?: string }
  | { kind: 'edge'; id: string }
  | { kind: 'activity'; id: string; nodeId?: string; edgeId?: string; attempt?: number };

export interface ExecutionFocus {
  runId: string;
  target: ExecutionFocusTarget;
}

export interface CanvasWorkspaceState {
  mode: CanvasMode;
  focus: ExecutionFocus | null;
  replayCursor: number | null;

  setMode: (mode: CanvasMode) => void;
  focusExecutionTarget: (runId: string, target: ExecutionFocusTarget) => void;
  setSelectedNodeId: (nodeId: string | null, runId?: string) => void;
  clearExecutionFocus: () => void;
  setReplayCursor: (cursor: number | null) => void;
}

export function getFocusedNodeId(focus: ExecutionFocus | null): string | null {
  if (!focus) return null;
  if (focus.target.kind === 'node') return focus.target.id;
  if (focus.target.kind === 'activity') return focus.target.nodeId ?? null;
  return null;
}

export function createCanvasWorkspaceStore(
  initialMode: CanvasMode = 'design',
): StoreApi<CanvasWorkspaceState> {
  return createStore<CanvasWorkspaceState>((set) => ({
    mode: initialMode,
    focus: null,
    replayCursor: null,

    setMode: (mode) => set({ mode }),
    focusExecutionTarget: (runId, target) => set({ focus: { runId, target } }),
    setSelectedNodeId: (nodeId, runId) =>
      set((state) => {
        if (!nodeId) {
          return { focus: null };
        }
        const effectiveRunId = runId ?? state.focus?.runId ?? '__design__';
        return { focus: { runId: effectiveRunId, target: { kind: 'node', id: nodeId } } };
      }),
    clearExecutionFocus: () => set({ focus: null }),
    setReplayCursor: (replayCursor) => set({ replayCursor }),
  }));
}

const fallbackWorkspaceStore = createCanvasWorkspaceStore('design');
const CanvasWorkspaceContext = createContext<StoreApi<CanvasWorkspaceState>>(fallbackWorkspaceStore);

export interface CanvasWorkspaceProviderProps {
  mode: CanvasMode;
  children: ReactNode;
}

/**
 * 局部工作区交互状态 Provider（官方 Zustand createStore + React Context 模式）：
 * - 严格只管理纯客户端 UI 交互态（mode、单一 ExecutionFocus、replayCursor）
 * - 每个页面/侧栏独立隔离，彻底消除跨路由/多 Run 全局 mode 与焦点污染
 */
export function CanvasWorkspaceProvider({ mode, children }: CanvasWorkspaceProviderProps) {
  const storeRef = useRef<StoreApi<CanvasWorkspaceState> | null>(null);
  if (!storeRef.current) {
    storeRef.current = createCanvasWorkspaceStore(mode);
  }

  useEffect(() => {
    storeRef.current?.getState().setMode(mode);
  }, [mode]);

  return createElement(CanvasWorkspaceContext.Provider, { value: storeRef.current }, children);
}

export function useCanvasWorkspace<T>(selector: (state: CanvasWorkspaceState) => T): T {
  const store = useContext(CanvasWorkspaceContext);
  return useStore(store, selector);
}

export function useCanvasWorkspaceStore(): StoreApi<CanvasWorkspaceState> {
  return useContext(CanvasWorkspaceContext);
}
