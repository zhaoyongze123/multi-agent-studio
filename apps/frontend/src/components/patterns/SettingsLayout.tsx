import type { ReactNode } from 'react';
import { AnimatedBackgroundIndicator } from '@/components/patterns/AnimatedBackgroundIndicator';
import { TransitionPanel } from '@/components/ui/upstream/motion-primitives/transition-panel';
import { Separator } from '@/components/ui/separator';
import { MOTION_TRANSITION } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface SettingsSectionItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

export interface SettingsLayoutProps {
  sections: SettingsSectionItem[];
  activeSection: string;
  onSelectSection: (id: string) => void;
  children: ReactNode;
  className?: string;
}

/**
 * L4 SettingsLayout: 迁移自 shadcn-admin/settings 左侧二级分栏 + 右侧内容分区模式。
 */
export function SettingsLayout({
  sections,
  activeSection,
  onSelectSection,
  children,
  className,
}: SettingsLayoutProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8',
        className,
      )}
    >
      <div
        role="tablist"
        aria-orientation="vertical"
        className="flex shrink-0 flex-row gap-1 overflow-x-auto lg:w-52 lg:flex-col"
      >
        {sections.map((sec) => {
          const active = sec.id === activeSection;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectSection(sec.id)}
              className={cn(
                'interactive-surface relative flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium',
                active
                  ? 'font-semibold text-[var(--accent-foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/60 hover:text-[var(--foreground)]',
              )}
            >
              <AnimatedBackgroundIndicator
                active={active}
                layoutGroupId="settings-layout-tabs"
                transition={MOTION_TRANSITION.layout}
                className="rounded-lg bg-[var(--accent)]"
              />
              {sec.icon && <span className="relative z-10 shrink-0">{sec.icon}</span>}
              <span className="relative z-10">{sec.label}</span>
            </button>
          );
        })}
      </div>

      <Separator orientation="vertical" className="hidden h-auto self-stretch lg:block" />

      <TransitionPanel
        activeIndex={Math.max(0, sections.findIndex((sec) => sec.id === activeSection))}
        transition={MOTION_TRANSITION.normal}
        className="min-w-0 flex-1 space-y-4"
      >
        {sections.map((sec) => (
          <div key={sec.id}>{sec.id === activeSection ? children : null}</div>
        ))}
      </TransitionPanel>
    </div>
  );
}
