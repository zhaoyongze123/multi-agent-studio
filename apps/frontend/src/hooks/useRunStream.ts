import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ExecutionEvent } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioApi } from '../lib/api.ts';
import { useRuntimeStore } from '../stores/runtime-store.ts';

export type StreamConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'closed';

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);
const MAX_RETRY_DELAY_MS = 10_000;

/**
 * 统一 SSE 运行时订阅 Hook：
 * 负责首帧快照加载、版本 DSL 绑定、增量事件流订阅、断线指数退避重连与快照补偿。
 */
export function useRunStream(runId: string | null | undefined) {
  const queryClient = useQueryClient();
  const setSnapshot = useRuntimeStore((s) => s.setSnapshot);
  const applyLiveEvent = useRuntimeStore((s) => s.applyLiveEvent);

  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [connectionState, setConnectionState] = useState<StreamConnectionState>('idle');
  const [error, setError] = useState<Error | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const retryAttemptRef = useRef(0);

  const retry = useCallback(() => {
    retryAttemptRef.current = 0;
    setError(null);
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!runId) {
      setDsl(null);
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

    const connect = async (isReconnect: boolean) => {
      if (cancelled) return;
      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');
      setError(null);

      try {
        const snapRes = await studioApi.getRunSnapshot(runId);
        if (cancelled) return;

        setDsl(snapRes.dsl);
        setSnapshot(snapRes.snapshot);

        if (TERMINAL_STATUSES.has(snapRes.snapshot?.status ?? '')) {
          setConnectionState('closed');
          return;
        }

        const afterSeq = snapRes.snapshot?.appliedSeq ?? 0;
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
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setConnectionState('error');
      }
    };

    void connect(false);

    return () => {
      cancelled = true;
      cleanupStream();
    };
  }, [runId, retryNonce, applyLiveEvent, queryClient, setSnapshot]);

  return { dsl, connectionState, error, retry };
}
