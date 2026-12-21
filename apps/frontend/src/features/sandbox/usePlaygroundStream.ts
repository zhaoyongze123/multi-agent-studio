import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatConnectionState } from '@/components/blocks/ai-elements/ConnectionStatusBanner';
import type { PlaygroundStreamEvent } from './api';

/**
 * 订阅单个 Sandbox Playground 会话的 SSE 流，接收实时流式文本与 Tool 调用轨迹，并暴露连接态与重连能力。
 */
export function usePlaygroundStream(
  sessionId: string | null,
  onEvent: (event: PlaygroundStreamEvent) => void,
) {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  const [connectionState, setConnectionState] = useState<ChatConnectionState>('idle');
  const [reconnectSeq, setReconnectSeq] = useState(0);

  const retry = useCallback(() => {
    setReconnectSeq((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!sessionId || typeof EventSource === 'undefined') {
      setConnectionState('idle');
      return;
    }
    setConnectionState('connecting');
    const devRole =
      typeof window !== 'undefined' ? window.sessionStorage.getItem('studio.devRole') : null;
    const query = devRole ? `?devRole=${encodeURIComponent(devRole)}` : '';
    const url = `/api/sandbox/playground/sessions/${encodeURIComponent(sessionId)}/stream${query}`;
    const es = new EventSource(url);

    es.onopen = () => {
      setConnectionState('connected');
    };

    es.onerror = () => {
      setConnectionState(es.readyState === EventSource.CLOSED ? 'error' : 'reconnecting');
    };

    es.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as PlaygroundStreamEvent;
        handlerRef.current(parsed);
      } catch {
        // Ignore malformed SSE heartbeats
      }
    };

    return () => {
      es.close();
    };
  }, [sessionId, reconnectSeq]);

  return { connectionState, retry };
}
