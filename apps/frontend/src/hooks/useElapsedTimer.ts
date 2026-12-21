import { useEffect, useState } from 'react';

export function formatElapsedDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSec = Math.floor(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${secs}s`;
}

export interface ElapsedSecondsState {
  hasValue: boolean;
  totalSeconds: number;
  minutes: number;
  seconds: number;
  ms: number;
}

/**
 * 纯逻辑实时计时器（基于真实 startedAt），返回结构化秒数以便 SlidingNumber 渲染滚动数字。
 */
export function useElapsedSeconds(
  startedAt?: string | null,
  active = false,
  finalDurationMs?: number | null,
): ElapsedSecondsState {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active || !startedAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, startedAt]);

  let elapsedMs: number | null = null;
  if (!active && typeof finalDurationMs === 'number' && Number.isFinite(finalDurationMs)) {
    elapsedMs = Math.max(0, finalDurationMs);
  } else if (startedAt) {
    const startMs = Date.parse(startedAt);
    if (Number.isFinite(startMs)) {
      elapsedMs = Math.max(0, now - startMs);
    }
  }

  if (elapsedMs === null) {
    return { hasValue: false, totalSeconds: 0, minutes: 0, seconds: 0, ms: 0 };
  }
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return { hasValue: true, totalSeconds, minutes, seconds, ms: Math.round(elapsedMs) };
}

/**
 * 基于真实开始时间（startedAt）每秒计算执行耗时；终态立即冻结并优先使用服务端记录的 finalDurationMs。
 * 刷新页面、切换会话、断线重连后计时仍与真实经过时间一致。
 */
export function useElapsedTimer(
  startedAt?: string | null,
  active = false,
  finalDurationMs?: number | null,
): string {
  const state = useElapsedSeconds(startedAt, active, finalDurationMs);
  if (!state.hasValue) return '';
  return formatElapsedDuration(state.ms);
}
