// Adapted from ibelick/motion-primitives (MIT License)
import { AnimatePresence, motion, type Transition } from 'motion/react';
import {
  Children,
  cloneElement,
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from '@/lib/utils';

export type AnimatedBackgroundProps = {
  children:
    | ReactElement<{ 'data-id': string; className?: string; children?: ReactNode }>[]
    | ReactElement<{ 'data-id': string; className?: string; children?: ReactNode }>;
  defaultValue?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: Transition;
  enableHover?: boolean;
};

export function AnimatedBackground({
  children,
  defaultValue,
  onValueChange,
  className,
  transition,
  enableHover = false,
}: AnimatedBackgroundProps) {
  const [activeId, setActiveId] = useState<string | null>(defaultValue ?? null);
  const uniqueId = useId();

  const handleSetActiveId = (id: string | null) => {
    setActiveId(id);
    onValueChange?.(id);
  };

  useEffect(() => {
    if (defaultValue !== undefined) {
      setActiveId(defaultValue);
    }
  }, [defaultValue]);

  return Children.map(children, (child, index) => {
    const id = child.props['data-id'];

    const interactionProps = enableHover
      ? {
          onMouseEnter: () => handleSetActiveId(id),
          onMouseLeave: () => handleSetActiveId(null),
        }
      : {
          onClick: () => handleSetActiveId(id),
        };

    return cloneElement(
      child as ReactElement<Record<string, unknown>>,
      {
        key: index,
        className: cn('relative inline-flex', child.props.className),
        'data-checked': activeId === id ? 'true' : 'false',
        ...interactionProps,
      },
      <>
        <AnimatePresence initial={false}>
          {activeId === id && (
            <motion.div
              layoutId={`background-${uniqueId}`}
              className={cn('absolute inset-0 rounded-md bg-[var(--accent)]', className)}
              transition={transition}
              initial={{ opacity: defaultValue ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
          )}
        </AnimatePresence>
        <div className="z-10">{child.props.children}</div>
      </>,
    );
  });
}

export interface AnimatedBackgroundIndicatorProps {
  active: boolean;
  layoutGroupId?: string;
  className?: string;
  transition?: Transition;
}

/**
 * 轻量滑动背景指示层：配合 Radix TabsTrigger / SidebarMenuButton 使用，不接管键盘焦点或点击事件。
 */
export function AnimatedBackgroundIndicator({
  active,
  layoutGroupId,
  className,
  transition = { type: 'spring', bounce: 0.15, duration: 0.24 },
}: AnimatedBackgroundIndicatorProps) {
  const fallbackId = useId();
  if (!active) return null;
  return (
    <motion.span
      layoutId={layoutGroupId ?? fallbackId}
      transition={transition}
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 rounded-md bg-[var(--accent)]',
        className,
      )}
    />
  );
}
