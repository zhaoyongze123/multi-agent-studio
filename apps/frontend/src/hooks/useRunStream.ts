import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { reduceExecutionEvent, type ExecutionEvent, type RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi, type RunRecord } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export type StreamConnectionState =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'closed';

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);
const MAX_RETRY_DELAY_MS = 10_000;
const MAX_SNAPSHOT_RETRIES = 5;

export function catchUpSnapshotWithEvents(
  snapshot: RunSnapshot | null,
  events: ExecutionEvent[],
): RunSnapshot | null {
  if (!snapshot || events.length === 0) return snapshot;
  let next = snapshot;
  for (const ev of events) {
    if (ev.runId !== next.runId || ev.seq <= (next.appliedSeq ?? 0)) continue;
    // Never leap over an event missing from the history cache. SSE resumes at
    // the last contiguous snapshot cursor and retrieves the missing events.
    if (ev.seq !== (next.appliedSeq ?? 0) + 1) break;
    next = reduceExecutionEvent(next, ev);
  }
  return next;
}

export function mergeExecutionEvents(
  existing: ExecutionEvent[] | undefined,
  incoming: ExecutionEvent[],
): ExecutionEvent[] {
  if (!incoming.length) return existing ?? [];
  if (
    incoming.length === 1 &&
    (!existing?.length || incoming[0]!.seq > existing[existing.length - 1]!.seq)
  ) {
    return [...(existing ?? []), incoming[0]!];
  }
  const bySeq = new Map<number, ExecutionEvent>();
  for (const ev of existing ?? []) {
    bySeq.set(ev.seq, ev);
  }
  for (const ev of incoming) {
    bySeq.set(ev.seq, ev);
  }
  return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
}

/**
 * 统一 SSE 运行时订阅 Hook：
 * - 切换 runId 时立即隔离并清空旧状态
 * - 首帧快照加载、事件历史缓存（['run-events', runId]）与版本 DSL 绑定
 * - 事件序号连续性校验（缺口自动从 lastSeq 增量拉取历史事件补偿）
 * - 快照加载失败与 SSE 断线指数退避重连
 */
export function useRunStream(runId: string | null | undefined) {
  const queryClient = useQueryClient();
  const setSnapshot = useRuntimeStore((s) => s.setSnapshot);
  const applyLiveEvent = useRuntimeStore((s) => s.applyLiveEvent);
  const clearExecutionFocus = useRuntimeStore((s) => s.clearExecutionFocus);

  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [runRecord, setRunRecord] = useState<RunRecord | null>(null);
  const [connectionState, setConnectionState] = useState<StreamConnectionState>('idle');
  const [error, setError] = useState<Error | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const retryAttemptRef = useRef(0);
  const lastSeqRef = useRef(0);

  const eventsQuery = useQuery({
    queryKey: ['run-events', runId],
    queryFn: async () => {
      if (!runId) return [] as ExecutionEvent[];
      const res = await studioApi.getRunEvents(runId, 0);
      const existing = queryClient.getQueryData<ExecutionEvent[]>(['run-events', runId]);
      return mergeExecutionEvents(existing, res.events);
    },
    enabled: Boolean(runId),
    staleTime: Infinity,
  });

  const retry = useCallback(() => {
    retryAttemptRef.current = 0;
    setError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    // Isolate runs immediately when runId changes
    setDsl(null);
    setRunRecord(null);
    setSnapshot(null);
    clearExecutionFocus();
    lastSeqRef.current = 0;
    retryAttemptRef.current = 0;

    if (!runId) {
      setConnectionState('idle');
      setError(null);
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupStream = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (source) {
        source.close();
        source = null;
      }
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      retryAttemptRef.current += 1;
      const delayMs = Math.min(
        1000 * Math.pow(2, Math.min(retryAttemptRef.current - 1, 4)),
        MAX_RETRY_DELAY_MS,
      );
      setConnectionState('reconnecting');
      reconnectTimer = setTimeout(() => {
        void connect(true);
      }, delayMs);
    };

    const connect = async (isReconnect: boolean) => {
      if (cancelled) return;
      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');
      setError(null);

      try {
        const previousSeq = lastSeqRef.current;
        const [snapRes, historyRes] = await Promise.all([
          studioApi.getRunSnapshot(runId),
          studioApi.getRunEvents(runId, previousSeq),
        ]);
        if (cancelled) return;

        retryAttemptRef.current = 0;
        const mergedEvents = queryClient.setQueryData<ExecutionEvent[]>(
          ['run-events', runId],
          (prev) => mergeExecutionEvents(prev, historyRes.events),
        );
        const caughtUpSnapshot = catchUpSnapshotWithEvents(snapRes.snapshot, mergedEvents ?? []);
        const afterSeq = caughtUpSnapshot?.appliedSeq ?? 0;
        lastSeqRef.current = afterSeq;

        setDsl(snapRes.dsl);
        setRunRecord(snapRes.run);
        setSnapshot(caughtUpSnapshot);
        queryClient.setQueryData(['run-snapshot', runId], {
          ...snapRes,
          snapshot: caughtUpSnapshot,
        });

        if (TERMINAL_STATUSES.has(caughtUpSnapshot?.status ?? '')) {
          setConnectionState('closed');
          return;
        }

        source = new EventSource(`/api/runs/${runId}/events?afterSeq=${afterSeq}`);

        source.onopen = () => {
          if (cancelled) return;
          retryAttemptRef.current = 0;
          setConnectionState('connected');
        };

        source.onmessage = (msg) => {
          if (cancelled) return;
          try {
            const ev = JSON.parse(msg.data) as ExecutionEvent;
            if (ev.runId !== runId) return;

            if (ev.seq <= lastSeqRef.current) {
              return;
            }
            if (ev.seq > lastSeqRef.current + 1) {
              // Sequence gap detected: re-sync full snapshot before continuing
              cleanupStream();
              void connect(true);
              return;
            }

            lastSeqRef.current = ev.seq;
            queryClient.setQueryData<ExecutionEvent[]>(['run-events', runId], (prev) =>
              mergeExecutionEvents(prev, [ev]),
            );
            applyLiveEvent(ev);

            if (
              ev.type === 'human.waiting' ||
              ev.type === 'workflow.completed' ||
              ev.type === 'workflow.failed' ||
              ev.type === 'workflow.cancelled'
            ) {
              queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
              queryClient.invalidateQueries({ queryKey: ['human-tasks', runId] });
              queryClient.invalidateQueries({ queryKey: ['runs'] });
              queryClient.invalidateQueries({ queryKey: ['run-snapshot', runId] });
            }
            if (
              ev.type === 'workflow.completed' ||
              ev.type === 'workflow.failed' ||
              ev.type === 'workflow.cancelled'
            ) {
              cleanupStream();
              setConnectionState('closed');
            }
          } catch {
            // ignore malformed frame
          }
        };

        source.onerror = () => {
          if (cancelled) return;
          cleanupStream();
          const currentStatus = useRuntimeStore.getState().snapshot?.status;
          if (currentStatus && TERMINAL_STATUSES.has(currentStatus)) {
            setConnectionState('closed');
            return;
          }
          scheduleReconnect();
        };
      } catch (err) {
        if (cancelled) return;
        const parsedErr = err instanceof Error ? err : new Error(String(err));
        setError(parsedErr);
        if (retryAttemptRef.current < MAX_SNAPSHOT_RETRIES) {
          scheduleReconnect();
        } else {
          setConnectionState('error');
        }
      }
    };

    void connect(false);

    return () => {
      cancelled = true;
      cleanupStream();
    };
  }, [runId, retryNonce, applyLiveEvent, clearExecutionFocus, queryClient, setSnapshot]);

  return {
    dsl,
    runRecord,
    events: eventsQuery.data ?? [],
    connectionState,
    error,
    retry,
  };
}
