// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition, type Variants } from 'motion/react';
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

interface DisclosureContextValue {
  open: boolean;
  toggle: () => void;
  variants?: { expanded: Variants['animate']; collapsed: Variants['exit'] };
  transition?: Transition;
}

const DisclosureContext = createContext<DisclosureContextValue | null>(null);

function useDisclosure() {
  const ctx = useContext(DisclosureContext);
  if (!ctx) {
    throw new Error('Disclosure components must be used within <Disclosure>');
  }
  return ctx;
}

export interface DisclosureProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
  variants?: { expanded: Variants['animate']; collapsed: Variants['exit'] };
  transition?: Transition;
}

export function Disclosure({
  open: openProp = false,
  onOpenChange,
  children,
  className,
  variants,
  transition,
}: DisclosureProps) {
  const [internalOpen, setInternalOpen] = useState(openProp);

  useEffect(() => {
    setInternalOpen(openProp);
  }, [openProp]);

  const toggle = () => {
    const next = !internalOpen;
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <DisclosureContext.Provider value={{ open: internalOpen, toggle, variants, transition }}>
      <div className={cn(className)}>{children}</div>
    </DisclosureContext.Provider>
  );
}

export function DisclosureTrigger({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const { toggle, open } = useDisclosure();

  return (
    <>
      {Children.map(children, (child) => {
        if (isValidElement<{ onClick?: () => void; className?: string; 'aria-expanded'?: boolean }>(child)) {
          return cloneElement(child as ReactElement<Record<string, unknown>>, {
            onClick: () => {
              toggle();
              child.props.onClick?.();
            },
            'aria-expanded': open,
            className: cn(className, child.props.className),
          });
        }
        return child;
      })}
    </>
  );
}

export function DisclosureContent({
  children,
  className,
  transition,
}: {
  children: ReactNode;
  className?: string;
  transition?: Transition;
}) {
  const { open, variants, transition: contextTransition } = useDisclosure();
  const uniqueId = useId();
  const resolvedTransition: Transition =
    transition ?? contextTransition ?? { duration: 0.2, ease: [0.16, 1, 0.3, 1] };

  const baseVariants: Variants = {
    collapsed: { height: 0, opacity: 0 },
    expanded: { height: 'auto', opacity: 1 },
  };

  const combinedVariants: Variants = {
    collapsed: variants?.collapsed ?? baseVariants.collapsed!,
    expanded: variants?.expanded ?? baseVariants.expanded!,
  };

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id={uniqueId}
          initial="collapsed"
          animate="expanded"
          exit="collapsed"
          variants={combinedVariants}
          transition={resolvedTransition}
          className={cn('overflow-hidden', className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
