import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { TextMorph } from '@/components/ui/upstream/motion-primitives/text-morph';
import { Button } from '@/components/ui/button';
import { MOTION_VARIANTS } from '@/lib/motion';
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
  const visible = state === 'reconnecting' || state === 'error';
  const isError = state === 'error';
  const message = isError
    ? detail || '实时连接已中断，部分最新进度可能未同步。'
    : detail || '实时连接波动，正在尝试自动重连…';

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="connection-banner"
          variants={MOTION_VARIANTS.fadeSlideUp}
          initial="initial"
          animate="animate"
          exit="exit"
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
            <TextMorph as="span" className="truncate font-medium">
              {message}
            </TextMorph>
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
