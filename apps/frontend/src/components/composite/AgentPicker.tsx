import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Search, Sparkles } from 'lucide-react';
import type { AgentItem } from '@/lib/api';
import { cn } from '../../lib/utils.ts';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover.tsx';
import { ResourceAvatar } from './ResourceAvatar.tsx';
import { StatusBadge } from './StatusBadge.tsx';

export interface AgentPickerProps {
  agents: AgentItem[];
  value: string;
  onChange: (agentId: string) => void;
  placeholder?: string;
  allowDefault?: boolean;
  defaultLabel?: string;
  defaultDescription?: string;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * 统一 Agent 选择器：展示资源头像、名称、简介、版本与来源，复用于应用主 Agent 与工作流节点配置。
 */
export function AgentPicker({
  agents,
  value,
  onChange,
  placeholder = '选择 Agent',
  allowDefault = false,
  defaultLabel = '默认应用主对话',
  defaultDescription = '使用系统内置主对话编排能力',
  disabled = false,
  className,
  'data-testid': testId,
}: AgentPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedAgent = useMemo(
    () => agents.find((item) => item.agentId === value) ?? null,
    [agents, value],
  );

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter((agent) => {
      const hay = [
        agent.name,
        agent.agentId,
        agent.summary ?? '',
        agent.description,
        agent.category ?? '',
        ...(agent.tags ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [agents, query]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          data-testid={testId}
          className={cn(
            'h-auto min-h-10 w-full justify-between gap-2 px-3 py-2 text-left font-normal',
            className,
          )}
        >
          {selectedAgent ? (
            <span className="flex min-w-0 items-center gap-2.5">
              <ResourceAvatar
                avatar={selectedAgent.avatar}
                name={selectedAgent.name}
                fallbackIcon="sparkles"
                size="xs"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-[var(--foreground)]">
                  {selectedAgent.name}
                </span>
                <span className="block truncate text-[11px] text-[var(--muted-foreground)]">
                  {selectedAgent.summary || selectedAgent.description}
                </span>
              </span>
            </span>
          ) : allowDefault && !value ? (
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[var(--muted)] text-[var(--muted-foreground)]">
                <Sparkles className="h-3 w-3" />
              </span>
              <span className="truncate text-sm text-[var(--foreground)]">{defaultLabel}</span>
            </span>
          ) : (
            <span className="truncate text-sm text-[var(--muted-foreground)]">
              {value || placeholder}
            </span>
          )}
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2 sm:w-96">
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索 Agent 名称、分类或能力..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
          {allowDefault && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                !value ? 'bg-[var(--primary)]/10' : 'hover:bg-[var(--muted)]/60',
              )}
            >
              <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)]">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--foreground)]">
                  {defaultLabel}
                </span>
                <span className="block truncate text-[11px] text-[var(--muted-foreground)]">
                  {defaultDescription}
                </span>
              </span>
              {!value && <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />}
            </button>
          )}

          {filteredAgents.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-[var(--muted-foreground)]">
              未找到匹配的 Agent
            </div>
          ) : (
            filteredAgents.map((agent) => {
              const selected = agent.agentId === value;
              const unavailable = agent.status === 'disabled' || agent.status === 'archived';
              return (
                <button
                  key={agent.agentId}
                  type="button"
                  disabled={unavailable}
                  onClick={() => {
                    onChange(agent.agentId);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                    selected ? 'bg-[var(--primary)]/10' : 'hover:bg-[var(--muted)]/60',
                    unavailable && 'cursor-not-allowed opacity-55',
                  )}
                >
                  <ResourceAvatar
                    avatar={agent.avatar}
                    name={agent.name}
                    fallbackIcon="sparkles"
                    size="sm"
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-[var(--foreground)]">
                        {agent.name}
                      </span>
                      {agent.version ? (
                        <span className="font-mono text-[10px] text-[var(--muted-foreground)]">
                          v{agent.version}
                        </span>
                      ) : null}
                      {unavailable && agent.status ? (
                        <StatusBadge status={agent.status} className="px-1.5 py-0 text-[10px]" />
                      ) : null}
                    </span>
                    <span className="block truncate text-[11px] text-[var(--muted-foreground)]">
                      {agent.summary || agent.description}
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] text-[var(--muted-foreground)]">
                      {agent.category ? `${agent.category} · ` : ''}
                      {agent.source} · {agent.agentId}
                    </span>
                  </span>
                  {selected && (
                    <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
