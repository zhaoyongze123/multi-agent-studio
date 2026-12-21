// Adapted from ibelick/motion-primitives (MIT License)
import { motion, useReducedMotion } from 'motion/react';
import React, { useMemo, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export type TextShimmerProps = {
  children: string;
  as?: keyof React.JSX.IntrinsicElements;
  className?: string;
  duration?: number;
  spread?: number;
};

function TextShimmerComponent({
  children,
  as = 'span',
  className,
  duration = 2,
  spread = 2,
}: TextShimmerProps) {
  const prefersReducedMotion = useReducedMotion();
  const MotionComponent = useMemo(
    () => motion.create(as as keyof React.JSX.IntrinsicElements) as typeof motion.span,
    [as],
  );

  const dynamicSpread = useMemo(() => {
    return children.length * spread;
  }, [children, spread]);

  if (prefersReducedMotion) {
    const StaticTag = as;
    return (
      <StaticTag className={cn('relative inline-block text-[var(--foreground)]', className)}>
        {children}
      </StaticTag>
    );
  }

  return (
    <MotionComponent
      className={cn(
        'relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent',
        '[--base-color:var(--muted-foreground)] [--base-gradient-color:var(--foreground)]',
        '[background-repeat:no-repeat,padding-box] [--bg:linear-gradient(90deg,transparent_calc(50%-var(--spread)),var(--base-gradient-color),transparent_calc(50%+var(--spread)))]',
        className,
      )}
      initial={{ backgroundPosition: '100% center' }}
      animate={{ backgroundPosition: '0% center' }}
      transition={{
        repeat: Infinity,
        duration,
        ease: 'linear',
      }}
      style={
        {
          '--spread': `${dynamicSpread}px`,
          backgroundImage: `var(--bg), linear-gradient(var(--base-color), var(--base-color))`,
        } as CSSProperties
      }
    >
      {children}
    </MotionComponent>
  );
}

export const TextShimmer = React.memo(TextShimmerComponent);
