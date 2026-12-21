import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { motion } from 'motion/react';
import { MOTION_SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface HoverCardContextValue {
  onOpen: () => void;
  onClose: () => void;
}

const HoverCardContext = React.createContext<HoverCardContextValue | null>(null);

export function HoverCard({
  children,
  openDelay = 220,
  closeDelay = 120,
}: {
  children: React.ReactNode;
  openDelay?: number;
  closeDelay?: number;
}) {
  const [open, setOpen] = React.useState(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const onOpen = React.useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => setOpen(true), openDelay);
  }, [openDelay]);

  const onClose = React.useCallback(() => {
    clearTimer();
    timerRef.current = setTimeout(() => setOpen(false), closeDelay);
  }, [closeDelay]);

  React.useEffect(() => () => clearTimer(), []);

  return (
    <HoverCardContext.Provider value={{ onOpen, onClose }}>
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        {children}
      </PopoverPrimitive.Root>
    </HoverCardContext.Provider>
  );
}

export function HoverCardTrigger({
  children,
  asChild = true,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Trigger>) {
  const ctx = React.useContext(HoverCardContext);
  return (
    <PopoverPrimitive.Trigger
      asChild={asChild}
      onMouseEnter={() => ctx?.onOpen()}
      onMouseLeave={() => ctx?.onClose()}
      {...props}
    >
      {children}
    </PopoverPrimitive.Trigger>
  );
}

export function HoverCardContent({
  className,
  side = 'right',
  sideOffset = 8,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  const ctx = React.useContext(HoverCardContext);
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        side={side}
        sideOffset={sideOffset}
        onMouseEnter={() => ctx?.onOpen()}
        onMouseLeave={() => ctx?.onClose()}
        onOpenAutoFocus={(e) => e.preventDefault()}
        asChild
        {...props}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 3 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={MOTION_SPRING.snappy}
          className={cn(
            'z-50 w-64 rounded-lg border border-[var(--border)] bg-[var(--popover)] p-3 text-xs text-[var(--popover-foreground)] shadow-lg outline-none',
            className,
          )}
        >
          {children}
        </motion.div>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}
