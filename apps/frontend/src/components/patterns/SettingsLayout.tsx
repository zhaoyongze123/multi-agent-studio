import type { ReactNode } from 'react';
import { Separator } from '@/components/ui/separator';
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
                'flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors',
                active
                  ? 'bg-[var(--accent)] font-semibold text-[var(--accent-foreground)]'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]',
              )}
            >
              {sec.icon}
              <span>{sec.label}</span>
            </button>
          );
        })}
      </div>

      <Separator orientation="vertical" className="hidden h-auto self-stretch lg:block" />

      <div className="min-w-0 flex-1 space-y-4">{children}</div>
    </div>
  );
}
