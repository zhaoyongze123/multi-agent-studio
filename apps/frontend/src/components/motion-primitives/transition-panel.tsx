// Adapted from ibelick/motion-primitives (MIT License)
import {
  AnimatePresence,
  motion,
  useIsPresent,
  type Transition,
  type Variants,
} from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type TransitionPanelProps = {
  activeKey: string;
  children: ReactNode;
  className?: string;
  transition?: Transition;
  variants?: Variants;
};

const DEFAULT_VARIANTS: Variants = {
  enter: { opacity: 0, y: 6, filter: 'blur(2px)' },
  center: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -4, filter: 'blur(2px)' },
};

function TransitionSlide({
  children,
  variants,
  transition,
}: {
  children: ReactNode;
  variants: Variants;
  transition: Transition;
}) {
  const isPresent = useIsPresent();
  return (
    <motion.div
      variants={variants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={transition}
      aria-hidden={!isPresent || undefined}
      data-exiting={!isPresent ? 'true' : undefined}
      inert={!isPresent || undefined}
      className={cn(
        'h-full min-h-0 w-full',
        !isPresent && 'pointer-events-none select-none',
      )}
    >
      {children}
    </motion.div>
  );
}

export function TransitionPanel({
  activeKey,
  children,
  className,
  transition = { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
  variants = DEFAULT_VARIANTS,
}: TransitionPanelProps) {
  return (
    <div className={cn('relative', className)}>
      <AnimatePresence initial={false} mode="popLayout">
        <TransitionSlide key={activeKey} variants={variants} transition={transition}>
          {children}
        </TransitionSlide>
      </AnimatePresence>
    </div>
  );
}
