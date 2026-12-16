import { create } from 'zustand';
import {
  createInitialSnapshot,
  reduceExecutionEvent,
  reduceExecutionEvents,
  type ExecutionEvent,
  type RunSnapshot,
} from '@studio/contracts';

export type CanvasMode = 'design' | 'live' | 'replay';

interface RuntimeStoreState {
  mode: CanvasMode;
  selectedNodeId: string | null;
  snapshot: RunSnapshot | null;
  replayEvents: ExecutionEvent[];
  replayCursor: number;

  setMode: (mode: CanvasMode) => void;
  setSelectedNodeId: (nodeId: string | null) => void;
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
  snapshot: null,
  replayEvents: [],
  replayCursor: 0,

  setMode: (mode) => set({ mode }),
  setSelectedNodeId: (selectedNodeId) => set({ selectedNodeId }),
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
