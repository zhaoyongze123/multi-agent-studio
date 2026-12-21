// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition, type Variants } from 'motion/react';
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
  enter: { opacity: 0, y: 8, filter: 'blur(2px)' },
  center: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -6, filter: 'blur(2px)' },
};

export function TransitionPanel({
  activeKey,
  children,
  className,
  transition = { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
  variants = DEFAULT_VARIANTS,
}: TransitionPanelProps) {
  return (
    <div className={cn('relative', className)}>
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          key={activeKey}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={transition}
          className="h-full min-h-0 w-full"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
