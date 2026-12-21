// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition, type Variants } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TransitionPanelProps {
  activeKey: string;
  children: ReactNode;
  className?: string;
  transition?: Transition;
  variants?: Variants;
}

const DEFAULT_VARIANTS: Variants = {
  enter: { opacity: 0, y: 4 },
  center: { opacity: 1, y: 0 },
  exit: { opacity: 0, transition: { duration: 0 } },
};

export function TransitionPanel({
  activeKey,
  children,
  className,
  transition = { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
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
