import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  notifyManager,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  reduceExecutionEvent,
  upcastExecutionEvent,
  upcastRunSnapshot,
  type ExecutionEvent,
  type HumanTaskDto,
  type RunSnapshot,
} from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi, type RunRecord } from '../lib/api.ts';

export type StreamConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'closed';

export interface RunSnapshotQueryData {
  run: RunRecord;
  dsl: WorkflowDSL | null;
  snapshot: RunSnapshot | null;
  nodeExecutions?: unknown[];
}

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);
const MAX_RETRY_DELAY_MS = 10_000;
const MAX_SNAPSHOT_RETRIES = 5;

export function runSnapshotQueryKey(runId: string | null | undefined) {
  return ['run-snapshot', runId] as const;
}

export function runEventsQueryKey(runId: string | null | undefined) {
  return ['run-events', runId] as const;
}

export function catchUpSnapshotWithEvents(
  snapshot: RunSnapshot | null,
  events: ExecutionEvent[],
): RunSnapshot | null {
  if (!snapshot) return null;
  let next = upcastRunSnapshot(snapshot);
  if (events.length === 0) return next;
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
 * Extract ordered human tasks directly from materialized RunSnapshot.humanTasks.
 * Optional fallback tasks from REST API are merged without duplicates for pre-v2 snapshots.
 */
export function selectRunHumanTasks(
  snapshot: RunSnapshot | null | undefined,
  fallbackTasks?: HumanTaskDto[],
): HumanTaskDto[] {
  const byId = new Map<string, HumanTaskDto>();
  for (const task of fallbackTasks ?? []) {
    byId.set(task.taskId, task);
  }
  if (snapshot?.humanTasks) {
    for (const task of Object.values(snapshot.humanTasks)) {
      const existing = byId.get(task.taskId);
      // Prefer richer formSchema/context if fallback has it, while trusting snapshot status transitions
      byId.set(task.taskId, {
        ...(existing ?? task),
        ...task,
        formSchema: task.formSchema.length > 0 ? task.formSchema : (existing?.formSchema ?? []),
        context:
          Object.keys(task.context).length > 0 ? task.context : (existing?.context ?? {}),
      });
    }
  }
  return Array.from(byId.values());
}

interface ActiveSseSubscription {
  runId: string;
  refCount: number;
  connectionState: StreamConnectionState;
  error: Error | null;
  retryAttempt: number;
  lastSeq: number;
  source: EventSource | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  cancelled: boolean;
  listeners: Set<(state: { connectionState: StreamConnectionState; error: Error | null }) => void>;
  retry: () => void;
  close: () => void;
}

const activeSseSubscriptions = new Map<string, ActiveSseSubscription>();

/**
 * Thin ref-counted SSE subscription: guarantees at most ONE EventSource per runId
 * and feeds incremental events straight into TanStack Query's cache via notifyManager.batch.
 */
function acquireRunSseSubscription(
  runId: string,
  queryClient: QueryClient,
  onStateChange: (state: { connectionState: StreamConnectionState; error: Error | null }) => void,
): { release: () => void; retry: () => void } {
  let sub = activeSseSubscriptions.get(runId);

  if (!sub) {
    const listeners = new Set<
      (state: { connectionState: StreamConnectionState; error: Error | null }) => void
    >();

    const created: ActiveSseSubscription = {
      runId,
      refCount: 0,
      connectionState: 'connecting',
      error: null,
      retryAttempt: 0,
      lastSeq: 0,
      source: null,
      reconnectTimer: null,
      cancelled: false,
      listeners,
      retry: () => {
        created.retryAttempt = 0;
        created.error = null;
        cleanupTransport();
        void connect(false);
      },
      close: () => {
        created.cancelled = true;
        cleanupTransport();
        activeSseSubscriptions.delete(runId);
      },
    };

    const emitState = (connectionState: StreamConnectionState, error: Error | null = created.error) => {
      created.connectionState = connectionState;
      created.error = error;
      for (const listener of created.listeners) {
        listener({ connectionState, error });
      }
    };

    const cleanupTransport = () => {
      if (created.reconnectTimer) {
        clearTimeout(created.reconnectTimer);
        created.reconnectTimer = null;
      }
      if (created.source) {
        created.source.close();
        created.source = null;
      }
    };

    const scheduleReconnect = () => {
      if (created.cancelled) return;
      created.retryAttempt += 1;
      const delayMs = Math.min(
        1000 * Math.pow(2, Math.min(created.retryAttempt - 1, 4)),
        MAX_RETRY_DELAY_MS,
      );
      emitState('reconnecting');
      created.reconnectTimer = setTimeout(() => {
        void connect(true);
      }, delayMs);
    };

    const connect = async (isReconnect: boolean) => {
      if (created.cancelled) return;
      emitState(isReconnect ? 'reconnecting' : 'connecting', null);

      try {
        const snapRes = await queryClient.fetchQuery<RunSnapshotQueryData>({
          queryKey: runSnapshotQueryKey(runId),
          queryFn: async () => {
            const res = await studioApi.getRunSnapshot(runId);
            return {
              ...res,
              snapshot: res.snapshot ? upcastRunSnapshot(res.snapshot) : null,
            };
          },
          staleTime: isReconnect ? 0 : 10_000,
        });
        if (created.cancelled) return;

        const baseSnapshot = snapRes.snapshot ? upcastRunSnapshot(snapRes.snapshot) : null;
        const cachedEvents = queryClient.getQueryData<ExecutionEvent[]>(runEventsQueryKey(runId));
        const caughtUpSnapshot = catchUpSnapshotWithEvents(baseSnapshot, cachedEvents ?? []);
        const afterSeq = caughtUpSnapshot?.appliedSeq ?? 0;

        created.retryAttempt = 0;
        created.lastSeq = afterSeq;

        if (caughtUpSnapshot !== snapRes.snapshot) {
          queryClient.setQueryData<RunSnapshotQueryData>(runSnapshotQueryKey(runId), {
            ...snapRes,
            snapshot: caughtUpSnapshot,
          });
        }

        if (TERMINAL_STATUSES.has(caughtUpSnapshot?.status ?? '')) {
          emitState('closed', null);
          return;
        }

        const source = new EventSource(`/api/runs/${runId}/events?afterSeq=${afterSeq}`);
        created.source = source;

        source.onopen = () => {
          if (created.cancelled) return;
          created.retryAttempt = 0;
          emitState('connected', null);
        };

        source.onmessage = (msg) => {
          if (created.cancelled) return;
          try {
            const ev = upcastExecutionEvent(JSON.parse(msg.data));
            if (ev.runId !== runId) return;

            if (ev.seq <= created.lastSeq) return;
            if (ev.seq > created.lastSeq + 1) {
              cleanupTransport();
              void connect(true);
              return;
            }

            created.lastSeq = ev.seq;

            // Use TanStack Query's native notifyManager.batch so snapshot + optional events update atomically.
            notifyManager.batch(() => {
              queryClient.setQueryData<RunSnapshotQueryData>(runSnapshotQueryKey(runId), (prev) => {
                if (!prev?.snapshot || prev.snapshot.runId !== runId) return prev;
                const nextSnap = reduceExecutionEvent(prev.snapshot, ev);
                if (nextSnap === prev.snapshot) return prev;
                return {
                  ...prev,
                  snapshot: nextSnap,
                  run: {
                    ...prev.run,
                    status: nextSnap.status,
                    latestSeq: nextSnap.appliedSeq,
                    ...(nextSnap.output ? { outputJson: nextSnap.output } : {}),
                    ...(nextSnap.finishedAt ? { finishedAt: nextSnap.finishedAt } : {}),
                  },
                };
              });

              // Only append to run-events cache when an observer actually has it loaded.
              if (queryClient.getQueryData<ExecutionEvent[]>(runEventsQueryKey(runId))) {
                queryClient.setQueryData<ExecutionEvent[]>(runEventsQueryKey(runId), (prev) =>
                  mergeExecutionEvents(prev, [ev]),
                );
              }
            });

            if (
              ev.type === 'human.waiting' ||
              ev.type === 'human.resolved' ||
              ev.type === 'workflow.completed' ||
              ev.type === 'workflow.failed' ||
              ev.type === 'workflow.cancelled'
            ) {
              void queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
              void queryClient.invalidateQueries({ queryKey: ['runs'] });
            }

            if (
              ev.type === 'workflow.completed' ||
              ev.type === 'workflow.failed' ||
              ev.type === 'workflow.cancelled'
            ) {
              void queryClient.invalidateQueries({ queryKey: runSnapshotQueryKey(runId) });
              cleanupTransport();
              emitState('closed', null);
            }
          } catch {
            // ignore malformed SSE frame
          }
        };

        source.onerror = () => {
          if (created.cancelled) return;
          cleanupTransport();
          const currentStatus = queryClient.getQueryData<RunSnapshotQueryData>(
            runSnapshotQueryKey(runId),
          )?.snapshot?.status;
          if (currentStatus && TERMINAL_STATUSES.has(currentStatus)) {
            emitState('closed', null);
            return;
          }
          scheduleReconnect();
        };
      } catch (err) {
        if (created.cancelled) return;
        const parsedErr = err instanceof Error ? err : new Error(String(err));
        if (created.retryAttempt < MAX_SNAPSHOT_RETRIES) {
          emitState('reconnecting', parsedErr);
          scheduleReconnect();
        } else {
          emitState('error', parsedErr);
        }
      }
    };

    activeSseSubscriptions.set(runId, created);
    sub = created;
    void connect(false);
  }

  sub.refCount += 1;
  sub.listeners.add(onStateChange);
  onStateChange({ connectionState: sub.connectionState, error: sub.error });

  let released = false;
  return {
    retry: () => sub?.retry(),
    release: () => {
      if (released || !sub) return;
      released = true;
      sub.listeners.delete(onStateChange);
      sub.refCount -= 1;
      if (sub.refCount <= 0) {
        sub.close();
      }
    },
  };
}

export interface UseRunDataOptions {
  /** Subscribe to live SSE updates for this runId. Defaults to false (read-only snapshot). */
  live?: boolean;
  /** Also fetch the full historical event log (needed for Replay or pre-v2 legacy fallback). */
  includeEvents?: boolean;
}

/**
 * 统一运行态服务端数据 Hook（100% 复用 TanStack Query 缓存与去重）：
 * - 按 runId 天然隔离，支持多 Run 并存（后台 Live + 侧栏查看历史互不串台）
 * - 自动兼容旧版快照 Upcaster
 * - 实时模式复用单连接引用计数 SSE 订阅器直接归约写入 Query Cache
 */
export function useRunData(
  runId: string | null | undefined,
  options: UseRunDataOptions = {},
) {
  const { live = false, includeEvents = false } = options;
  const queryClient = useQueryClient();

  const [streamState, setStreamState] = useState<{
    connectionState: StreamConnectionState;
    error: Error | null;
  }>({ connectionState: live && runId ? 'connecting' : 'idle', error: null });
  const [retryHandle, setRetryHandle] = useState<(() => void) | null>(null);

  const snapshotQuery = useQuery<RunSnapshotQueryData>({
    queryKey: runSnapshotQueryKey(runId),
    queryFn: async () => {
      const res = await studioApi.getRunSnapshot(runId!);
      return {
        ...res,
        snapshot: res.snapshot ? upcastRunSnapshot(res.snapshot) : null,
      };
    },
    enabled: Boolean(runId),
    staleTime: live ? Infinity : 10_000,
  });

  const eventsQuery = useQuery<ExecutionEvent[]>({
    queryKey: runEventsQueryKey(runId),
    queryFn: async () => {
      const res = await studioApi.getRunEvents(runId!, 0);
      const existing = queryClient.getQueryData<ExecutionEvent[]>(runEventsQueryKey(runId));
      return mergeExecutionEvents(
        existing,
        res.events.map((ev) => upcastExecutionEvent(ev)),
      );
    },
    enabled: Boolean(runId) && includeEvents,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!runId || !live) {
      setStreamState({ connectionState: 'idle', error: null });
      setRetryHandle(null);
      return;
    }

    const handle = acquireRunSseSubscription(runId, queryClient, setStreamState);
    setRetryHandle(() => handle.retry);

    return () => {
      handle.release();
    };
  }, [runId, live, queryClient]);

  const snapshot = useMemo(() => {
    const raw = snapshotQuery.data?.snapshot ?? null;
    if (!raw) return null;
    if (!includeEvents || !eventsQuery.data?.length) return raw;
    return catchUpSnapshotWithEvents(raw, eventsQuery.data);
  }, [snapshotQuery.data?.snapshot, includeEvents, eventsQuery.data]);

  const humanTasks = useMemo(() => selectRunHumanTasks(snapshot), [snapshot]);

  const retry = useCallback(() => {
    if (retryHandle) {
      retryHandle();
    } else {
      void snapshotQuery.refetch();
      if (includeEvents) void eventsQuery.refetch();
    }
  }, [retryHandle, snapshotQuery, includeEvents, eventsQuery]);

  const error =
    streamState.error ??
    (snapshotQuery.error instanceof Error
      ? snapshotQuery.error
      : snapshotQuery.error
        ? new Error(String(snapshotQuery.error))
        : null);

  return {
    runRecord: snapshotQuery.data?.run ?? null,
    dsl: snapshotQuery.data?.dsl ?? null,
    snapshot,
    events: eventsQuery.data ?? [],
    humanTasks,
    connectionState: streamState.connectionState,
    isLoading: snapshotQuery.isLoading,
    isError: Boolean(error),
    error,
    retry,
  };
}

/**
 * Fine-grained TanStack Query selector hook for RunSnapshot slices.
 */
export function useRunSnapshot<T = RunSnapshot | null>(
  runId: string | null | undefined,
  select?: (snapshot: RunSnapshot | null) => T,
): T | undefined {
  const query = useQuery<RunSnapshotQueryData, Error, T>({
    queryKey: runSnapshotQueryKey(runId),
    queryFn: async () => {
      const res = await studioApi.getRunSnapshot(runId!);
      return {
        ...res,
        snapshot: res.snapshot ? upcastRunSnapshot(res.snapshot) : null,
      };
    },
    enabled: Boolean(runId),
    select: (data) => {
      const snap = data.snapshot ?? null;
      return select ? select(snap) : (snap as T);
    },
  });
  return query.data;
}

/**
 * Live SSE stream convenience hook (thin alias over useRunData({ live: true })).
 */
export function useRunStream(runId: string | null | undefined) {
  return useRunData(runId, { live: true });
}
