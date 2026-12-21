// Adapted from ibelick/motion-primitives (MIT License)
import { motion, type Variants } from 'motion/react';
import { Children, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface AnimatedGroupProps {
  children: ReactNode;
  className?: string;
  staggerChildren?: number;
  variants?: {
    container?: Variants;
    item?: Variants;
  };
}

const DEFAULT_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] },
  },
};

export function AnimatedGroup({
  children,
  className,
  staggerChildren = 0.05,
  variants,
}: AnimatedGroupProps) {
  const containerVariants: Variants = variants?.container ?? {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren },
    },
  };
  const itemVariants = variants?.item ?? DEFAULT_ITEM_VARIANTS;

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={containerVariants}
      className={cn(className)}
    >
      {Children.map(children, (child, index) => (
        <motion.div key={index} variants={itemVariants}>
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}
