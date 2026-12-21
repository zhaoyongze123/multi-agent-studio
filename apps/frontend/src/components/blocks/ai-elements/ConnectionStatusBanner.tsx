import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ChatConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface ConnectionStatusBannerProps {
  state: ChatConnectionState;
  detail?: string | null;
  onReconnect?: () => void;
  className?: string;
}

export function ConnectionStatusBanner({
  state,
  detail,
  onReconnect,
  className,
}: ConnectionStatusBannerProps) {
  if (state !== 'reconnecting' && state !== 'error') return null;

  const isError = state === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="chat-connection-banner"
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs',
        isError
          ? 'border-[var(--destructive)]/40 bg-[var(--destructive)]/10 text-[var(--destructive)]'
          : 'border-[var(--warning)]/40 bg-[var(--warning)]/10 text-[var(--warning)]',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {isError ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="truncate font-medium">
          {isError
            ? detail || '实时连接已中断，部分最新进度可能未同步。'
            : detail || '实时连接波动，正在尝试自动重连…'}
        </span>
      </div>
      {onReconnect ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onReconnect}
          className="h-6 gap-1 px-2 text-[11px]"
          data-testid="chat-reconnect-btn"
        >
          <RefreshCw className="h-3 w-3" />
          立即重连
        </Button>
      ) : null}
    </div>
  );
}
