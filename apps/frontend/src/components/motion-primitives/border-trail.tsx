// Adapted from ibelick/motion-primitives (MIT License)
import { motion, useReducedMotion, type Transition } from 'motion/react';
import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export type BorderTrailProps = {
  className?: string;
  size?: number;
  transition?: Transition;
  onAnimationComplete?: () => void;
  style?: CSSProperties;
};

/**
 * 仅用于真实运行中的活跃节点/卡片边界提示（终态必须卸载）。
 */
export function BorderTrail({
  className,
  size = 60,
  transition,
  onAnimationComplete,
  style,
}: BorderTrailProps) {
  const prefersReducedMotion = useReducedMotion();
  const defaultTransition: Transition = {
    repeat: Infinity,
    duration: 5,
    ease: 'linear',
  };

  if (prefersReducedMotion) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] border border-[var(--running)]/50"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(var(--foreground),var(--foreground))]"
    >
      <motion.div
        className={cn(
          'absolute aspect-square bg-[radial-gradient(circle,var(--running),transparent_70%)]',
          className,
        )}
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${size}px)`,
          ...style,
        }}
        animate={{
          offsetDistance: ['0%', '100%'],
        }}
        transition={transition || defaultTransition}
        onAnimationComplete={onAnimationComplete}
      />
    </div>
  );
}
