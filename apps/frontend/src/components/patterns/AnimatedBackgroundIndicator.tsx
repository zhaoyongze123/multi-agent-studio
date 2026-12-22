import { motion, type Transition } from 'motion/react';
import { cn } from '@/lib/utils';

export interface AnimatedBackgroundIndicatorProps {
  active: boolean;
  layoutGroupId?: string;
  className?: string;
  transition?: Transition;
}

/**
 * 轻量滑动背景指示层：配合 Radix TabsTrigger / SidebarMenuButton 使用，不接管键盘焦点或点击事件。
 */
export function AnimatedBackgroundIndicator({
  active,
  layoutGroupId,
  className,
  transition = { type: 'spring', bounce: 0.15, duration: 0.24 },
}: AnimatedBackgroundIndicatorProps) {
  if (!active) return null;

  return (
    <motion.span
      aria-hidden="true"
      layoutId={layoutGroupId}
      transition={transition}
      className={cn(
        'pointer-events-none absolute inset-0 rounded-[inherit] bg-[var(--accent)]',
        className,
      )}
    />
  );
}
