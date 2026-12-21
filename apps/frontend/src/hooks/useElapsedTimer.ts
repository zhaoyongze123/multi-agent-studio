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

/**
 * 基于真实开始时间（startedAt）每秒计算执行耗时；终态立即冻结并优先使用服务端记录的 finalDurationMs。
 * 刷新页面、切换会话、断线重连后计时仍与真实经过时间一致。
 */
export function useElapsedTimer(
  startedAt?: string | null,
  active = false,
  finalDurationMs?: number | null,
): string {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active || !startedAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, startedAt]);

  if (!active && typeof finalDurationMs === 'number' && Number.isFinite(finalDurationMs)) {
    return formatElapsedDuration(finalDurationMs);
  }
  if (!startedAt) return '';
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs)) return '';
  return formatElapsedDuration(Math.max(0, now - startMs));
}
