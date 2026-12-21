// Adapted from ibelick/motion-primitives (MIT License)
import { motion, type Transition } from 'motion/react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

export interface AnimatedBackgroundIndicatorProps {
  active: boolean;
  layoutGroupId?: string;
  className?: string;
  transition?: Transition;
}

/**
 * 轻量滑动背景指示层：配合 Radix TabsTrigger / 导航项使用，不接管键盘焦点或点击事件。
 */
export function AnimatedBackgroundIndicator({
  active,
  layoutGroupId,
  className,
  transition = { type: 'spring', bounce: 0.15, duration: 0.24 },
}: AnimatedBackgroundIndicatorProps) {
  const fallbackId = useId();
  if (!active) return null;
  return (
    <motion.span
      layoutId={layoutGroupId ?? fallbackId}
      transition={transition}
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 rounded-md bg-[var(--accent)]',
        className,
      )}
    />
  );
}
