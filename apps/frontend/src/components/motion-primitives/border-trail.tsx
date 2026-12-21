// Adapted from ibelick/motion-primitives (MIT License)
import { motion, type Transition } from 'motion/react';
import { cn } from '@/lib/utils';

export interface BorderTrailProps {
  className?: string;
  size?: number;
  transition?: Transition;
}

/**
 * 仅用于真实运行中的活跃节点/卡片边界提示（终态必须卸载）。
 */
export function BorderTrail({
  className,
  size = 48,
  transition = { repeat: Infinity, duration: 2.2, ease: 'linear' },
}: BorderTrailProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(var(--foreground),var(--foreground))]"
    >
      <motion.div
        className={cn(
          'aspect-square bg-[var(--running)]/70',
          className,
        )}
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round 12px)`,
        }}
        animate={{
          offsetDistance: ['0%', '100%'],
        }}
        transition={transition}
      />
    </div>
  );
}
