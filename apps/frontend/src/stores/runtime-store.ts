import { create } from 'zustand';
import {
  createInitialSnapshot,
  reduceExecutionEvent,
  reduceExecutionEvents,
  type ExecutionEvent,
  type RunSnapshot,
} from '@studio/contracts';

export type CanvasMode = 'design' | 'live' | 'replay';

export type ExecutionFocusTarget =
  | { kind: 'node'; id: string; attempt?: number }
  | { kind: 'edge'; id: string }
  | { kind: 'activity'; id: string; nodeId?: string; edgeId?: string; attempt?: number };

export interface ExecutionFocus {
  runId: string;
  target: ExecutionFocusTarget;
}

interface RuntimeStoreState {
  mode: CanvasMode;
  selectedNodeId: string | null;
  focus: ExecutionFocus | null;
  snapshot: RunSnapshot | null;
  replayEvents: ExecutionEvent[];
  replayCursor: number;

  setMode: (mode: CanvasMode) => void;
  setSelectedNodeId: (nodeId: string | null) => void;
  focusExecutionTarget: (runId: string, target: ExecutionFocusTarget) => void;
  clearExecutionFocus: () => void;
  setSnapshot: (snapshot: RunSnapshot | null) => void;
  applyLiveEvent: (event: ExecutionEvent) => void;
  loadReplay: (
    runId: string,
    workflowId: string,
    versionId: string,
    events: ExecutionEvent[],
  ) => void;
  seekReplay: (cursor: number) => void;
}

export const useRuntimeStore = create<RuntimeStoreState>((set, get) => ({
  mode: 'design',
  selectedNodeId: null,
  focus: null,
  snapshot: null,
  replayEvents: [],
  replayCursor: 0,

  setMode: (mode) => set({ mode }),
  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId }),
  focusExecutionTarget: (runId, target) => {
    const nodeId =
      target.kind === 'node'
        ? target.id
        : target.kind === 'activity'
          ? target.nodeId ?? null
          : null;
    set((state) => ({
      focus: { runId, target },
      selectedNodeId: nodeId ?? state.selectedNodeId,
    }));
  },
  clearExecutionFocus: () => set({ focus: null }),
  setSnapshot: (snapshot) => set({ snapshot }),

  applyLiveEvent: (event) => {
    const current = get().snapshot;
    if (!current || current.runId !== event.runId) return;
    const next = reduceExecutionEvent(current, event);
    if (next !== current) {
      set({ snapshot: next });
    }
  },

  loadReplay: (runId, workflowId, versionId, events) => {
    const init = createInitialSnapshot(runId, workflowId, versionId);
    const full = reduceExecutionEvents(init, events);
    set({
      mode: 'replay',
      replayEvents: events,
      replayCursor: events.length,
      snapshot: full,
    });
  },

  seekReplay: (cursor) => {
    const { replayEvents, snapshot } = get();
    if (!snapshot) return;
    const clamped = Math.max(0, Math.min(cursor, replayEvents.length));
    const init = createInitialSnapshot(
      snapshot.runId,
      snapshot.workflowId,
      snapshot.workflowVersionId,
    );
    const sliced = replayEvents.slice(0, clamped);
    set({
      replayCursor: clamped,
      snapshot: reduceExecutionEvents(init, sliced),
    });
  },
}));
