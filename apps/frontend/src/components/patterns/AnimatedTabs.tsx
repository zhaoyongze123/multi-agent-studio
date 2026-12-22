import type * as React from 'react';
import { AnimatedBackgroundIndicator } from '@/components/patterns/AnimatedBackgroundIndicator';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface AnimatedTabTriggerProps
  extends React.ComponentPropsWithoutRef<typeof TabsTrigger> {
  /** 当前 Tab 是否激活 */
  active: boolean;
  /** 共享布局分组 ID，同一组互斥 Tab 必须传入相同 ID */
  layoutGroupId: string;
  /** 共享背景指示器样式 */
  indicatorClassName?: string;
}

/**
 * 带共享元素指示器的 Tab 触发器（MP-001 组合 shadcn TabsTrigger）。
 * 保留 Radix Tabs 的完整键盘导航与无障碍语义。
 */
export function AnimatedTabTrigger({
  active,
  layoutGroupId,
  indicatorClassName,
  className,
  children,
  ...props
}: AnimatedTabTriggerProps) {
  return (
    <TabsTrigger
      className={cn(
        'relative bg-transparent shadow-none data-[state=active]:bg-transparent data-[state=active]:shadow-none',
        className,
      )}
      {...props}
    >
      <AnimatedBackgroundIndicator
        active={active}
        layoutGroupId={layoutGroupId}
        transition={MOTION_TRANSITION.layout}
        className={cn('bg-[var(--background)] shadow-xs', indicatorClassName)}
      />
      <span className="relative z-10 flex items-center gap-1.5">{children}</span>
    </TabsTrigger>
  );
}

export interface SegmentedTabItem {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
  disabled?: boolean;
}

export interface AnimatedSegmentedTabsProps {
  items: SegmentedTabItem[];
  value: string;
  onValueChange: (value: string) => void;
  layoutGroupId: string;
  ariaLabel?: string;
  className?: string;
  listClassName?: string;
  panelClassName?: string;
}

/**
 * 协调式分段标签页（MP-001 + MP-005 组合模式）
 *
 * 将共享元素指示器（AnimatedTabTrigger）与内容区协调过渡（TransitionPanel）组合为开箱即用的切换模式。
 * 注意：若面板内部包含不可卸载的重型实例（如 React Flow 画布），请直接使用 AnimatedTabTrigger 并自行管理显隐。
 */
export function AnimatedSegmentedTabs({
  items,
  value,
  onValueChange,
  layoutGroupId,
  ariaLabel = '视图切换',
  className,
  listClassName,
  panelClassName,
}: AnimatedSegmentedTabsProps) {
  const activeItem = items.find((item) => item.id === value) ?? items[0];

  return (
    <Tabs value={value} onValueChange={onValueChange} className={cn('space-y-2', className)}>
      <TabsList
        aria-label={ariaLabel}
        className={cn(
          'inline-flex h-auto rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-1',
          listClassName,
        )}
      >
        {items.map((item) => (
          <AnimatedTabTrigger
            key={item.id}
            value={item.id}
            disabled={item.disabled}
            active={item.id === activeItem?.id}
            layoutGroupId={layoutGroupId}
            className="h-7 rounded px-2.5 py-1 text-xs font-medium"
          >
            {item.label}
          </AnimatedTabTrigger>
        ))}
      </TabsList>

      {activeItem && (
        <TransitionPanel
          activeIndex={Math.max(0, items.findIndex((item) => item.id === activeItem.id))}
          transition={MOTION_TRANSITION.normal}
          className={panelClassName}
        >
          {items.map((item) => (
            <div key={item.id}>{item.content}</div>
          ))}
        </TransitionPanel>
      )}
    </Tabs>
  );
}
