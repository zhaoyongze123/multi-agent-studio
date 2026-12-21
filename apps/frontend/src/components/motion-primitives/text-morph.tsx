// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition, type Variants } from 'motion/react';
import { useId, useMemo, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export type TextMorphProps = {
  children: string;
  as?: keyof React.JSX.IntrinsicElements;
  className?: string;
  style?: CSSProperties;
  variants?: Variants;
  transition?: Transition;
};

const DEFAULT_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

const DEFAULT_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 280,
  damping: 18,
  mass: 0.3,
};

export function TextMorph({
  children,
  as = 'p',
  className,
  style,
  variants,
  transition,
}: TextMorphProps) {
  const uniqueId = useId();
  const MotionComponent = useMemo(
    () => motion.create(as as keyof React.JSX.IntrinsicElements) as typeof motion.span,
    [as],
  );

  const characters = useMemo(() => {
    const charCounts: Record<string, number> = {};

    return children.split('').map((char) => {
      const lowerChar = char.toLowerCase();
      charCounts[lowerChar] = (charCounts[lowerChar] || 0) + 1;

      return {
        id: `${uniqueId}-${lowerChar}${charCounts[lowerChar]}`,
        label: char === ' ' ? '\u00A0' : char,
      };
    });
  }, [children, uniqueId]);

  return (
    <MotionComponent
      className={cn('inline-flex items-baseline', className)}
      aria-label={children}
      style={style}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {characters.map((character) => (
          <motion.span
            key={character.id}
            layoutId={character.id}
            layout="position"
            className="inline-block"
            aria-hidden="true"
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants || DEFAULT_VARIANTS}
            transition={transition || DEFAULT_TRANSITION}
          >
            {character.label}
          </motion.span>
        ))}
      </AnimatePresence>
    </MotionComponent>
  );
}
