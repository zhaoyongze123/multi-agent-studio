import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Disclosure,
  DisclosureContent,
  DisclosureTrigger,
} from '@/components/ui/upstream/motion-primitives/disclosure';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface ExpandableSectionProps {
  /** 触发栏左侧主内容 */
  title: ReactNode;
  /** 触发栏右侧附加信息（如耗时、状态标签），位于展开箭头之前 */
  trailing?: ReactNode;
  /** 受控展开状态 */
  open?: boolean;
  /** 非受控默认展开状态 */
  defaultOpen?: boolean;
  /** 状态变更回调 */
  onOpenChange?: (open: boolean) => void;
  /** 是否允许展开；为 false 时退化为不可点击的静态行 */
  collapsible?: boolean;
  /** 展开后的内容区 */
  children?: ReactNode;
  className?: string;
  triggerClassName?: string;
  contentClassName?: string;
  'data-testid'?: string;
}

/**
 * 渐进披露折叠区块（MP-004 组合模式）
 *
 * 封装无障碍触发器（aria-expanded、焦点环、箭头状态指示）与 Disclosure 平滑过渡，
 * 适用于工具调用详情、运行参数预览、高级配置折叠等场景。
 */
export function ExpandableSection({
  title,
  trailing,
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  collapsible = true,
  children,
  className,
  triggerClassName,
  contentClassName,
  'data-testid': dataTestId,
  ...rest
}: ExpandableSectionProps & Record<`data-${string}`, string | undefined>) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!collapsible) return;
    if (!isControlled) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  const triggerNode = (
    <button
      type="button"
      onClick={() => handleOpenChange(!open)}
      disabled={!collapsible}
      aria-expanded={collapsible ? open : undefined}
      className={cn(
        'group flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-1 py-1 text-left transition-colors',
        collapsible
          ? 'cursor-pointer hover:bg-[var(--muted)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'
          : 'cursor-default',
        triggerClassName,
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5">{title}</span>
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
        {trailing}
        {collapsible ? (
          open ? (
            <ChevronDown className="h-3 w-3 text-[var(--muted-foreground)]" />
          ) : (
            <ChevronRight className="h-3 w-3 text-[var(--muted-foreground)] opacity-70 group-hover:opacity-100" />
          )
        ) : null}
      </span>
    </button>
  );

  if (!collapsible || children === undefined || children === null) {
    return (
      <div data-testid={dataTestId} className={cn('min-w-0 text-xs', className)} {...rest}>
        {triggerNode}
      </div>
    );
  }

  return (
    <div data-testid={dataTestId} className={cn('min-w-0 text-xs', className)} {...rest}>
      <Disclosure
        open={open}
        onOpenChange={handleOpenChange}
        transition={MOTION_TRANSITION.disclosure}
      >
        <DisclosureTrigger>{triggerNode}</DisclosureTrigger>
        <DisclosureContent className={contentClassName}>{children}</DisclosureContent>
      </Disclosure>
    </div>
  );
}
