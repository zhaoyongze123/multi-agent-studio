import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { motion } from 'motion/react';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export const DropdownMenu = PopoverPrimitive.Root;
export const DropdownMenuTrigger = PopoverPrimitive.Trigger;

export function DropdownMenuContent({
  className,
  align = 'end',
  sideOffset = 4,
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        role="menu"
        asChild
        {...props}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={MOTION_TRANSITION.fast}
          className={cn(
            'z-50 min-w-[9rem] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--popover)] p-1 text-[var(--popover-foreground)] shadow-md outline-none',
            className,
          )}
        >
          {children}
        </motion.div>
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('my-1 h-px bg-[var(--border)]', className)} {...props} />;
}

export function DropdownMenuItem({
  className,
  destructive = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { destructive?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        'interactive-surface flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ring)] disabled:pointer-events-none disabled:opacity-50',
        destructive
          ? 'text-[var(--destructive)] hover:bg-[var(--destructive)]/10'
          : 'text-[var(--foreground)] hover:bg-[var(--accent)]',
        className,
      )}
      {...props}
    />
  );
}
