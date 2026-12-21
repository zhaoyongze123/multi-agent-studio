// Adapted from ibelick/motion-primitives (MIT License)
import { motion, type SpringOptions, useScroll, useSpring } from 'motion/react';
import type { RefObject } from 'react';
import { cn } from '@/lib/utils';

export type ScrollProgressProps = {
  className?: string;
  springOptions?: SpringOptions;
  containerRef?: RefObject<HTMLDivElement | null>;
};

const DEFAULT_SPRING_OPTIONS: SpringOptions = {
  stiffness: 200,
  damping: 50,
  restDelta: 0.001,
};

export function ScrollProgress({
  className,
  springOptions,
  containerRef,
}: ScrollProgressProps) {
  const { scrollYProgress } = useScroll(
    containerRef ? { container: containerRef as RefObject<HTMLElement> } : undefined,
  );

  const scaleX = useSpring(scrollYProgress, {
    ...DEFAULT_SPRING_OPTIONS,
    ...(springOptions ?? {}),
  });

  return (
    <motion.div
      aria-hidden="true"
      className={cn('inset-x-0 top-0 h-0.5 origin-left bg-[var(--primary)]/60', className)}
      style={{
        scaleX,
      }}
    />
  );
}
