// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition } from 'motion/react';
import { useId, useMemo } from 'react';
import { cn } from '@/lib/utils';

export interface TextMorphProps {
  children: string;
  as?: 'p' | 'span' | 'div';
  className?: string;
  transition?: Transition;
}

export function TextMorph({
  children,
  as = 'span',
  className,
  transition = { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
}: TextMorphProps) {
  const uniqueId = useId();
  const MotionComponent = motion[as];

  const characters = useMemo(() => {
    const counts: Record<string, number> = {};
    return children.split('').map((char) => {
      const lower = char.toLowerCase();
      counts[lower] = (counts[lower] ?? 0) + 1;
      return {
        id: `${uniqueId}-${lower}${counts[lower]}`,
        label: char === ' ' ? '\u00A0' : char,
      };
    });
  }, [children, uniqueId]);

  return (
    <MotionComponent className={cn('inline-flex items-baseline', className)} aria-label={children}>
      <AnimatePresence mode="popLayout" initial={false}>
        {characters.map((c) => (
          <motion.span
            key={c.id}
            layoutId={c.id}
            className="inline-block"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            {c.label}
          </motion.span>
        ))}
      </AnimatePresence>
    </MotionComponent>
  );
}
