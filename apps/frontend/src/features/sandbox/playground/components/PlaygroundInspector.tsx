import { BookOpen, Cpu, Wrench } from 'lucide-react';
import { MarkdownContent } from '@/components/blocks/ai-elements/MarkdownContent';
import { ToolCallList } from '@/components/blocks/ai-elements/ToolCallCard';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { ModelDefinitionDto } from '@studio/contracts';
import type {
  PlaygroundMessageDto,
  PlaygroundToolTraceDto,
  SandboxAgentConfigDto,
  SandboxSkillDto,
} from '../../api';
import { toDiagnosticToolItems } from '../adapters';

interface PlaygroundInspectorProps {
  selectedAgent: SandboxAgentConfigDto | null;
  selectedModel: ModelDefinitionDto | null;
  latestAssistantMsg: PlaygroundMessageDto | null;
  skillMap: Map<string, SandboxSkillDto>;
  expandedSkillId: string | null;
  onToggleSkill: (skillId: string) => void;
  allToolTraces: PlaygroundToolTraceDto[];
}

/** 右侧运行态 Inspector：展示运行配置快照、已加载 Skills 与授权工具调用追踪 */
export function PlaygroundInspector({
  selectedAgent,
  selectedModel,
  latestAssistantMsg,
  skillMap,
  expandedSkillId,
  onToggleSkill,
  allToolTraces,
}: PlaygroundInspectorProps) {
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-y-auto bg-[var(--muted)]/10 p-4 lg:col-span-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            <Cpu className="h-3.5 w-3.5 text-[var(--primary)]" />
            运行配置快照
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--muted-foreground)]">当前模型</span>
            <Badge variant="primary" className="font-mono text-[11px]">
              {latestAssistantMsg?.modelUsed ?? selectedModel?.modelId ?? '-'}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--muted-foreground)]">凭证状态</span>
            <StatusBadge
              status={selectedModel?.configured ? 'connected' : 'pending'}
              label={
                selectedModel?.configured
                  ? `${selectedModel.providerName} 凭证已就绪`
                  : `${selectedModel?.providerName ?? '供应商'} 未配置 API Key`
              }
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--muted-foreground)]">执行快照 ID</span>
            <span className="font-mono text-[11px] text-[var(--foreground)]">
              {latestAssistantMsg?.snapshotId ?? '发送首条消息后锁定'}
            </span>
          </div>
          <Separator />
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            每次推理前捕获不可变配置快照；运行中途修改 Agent / Skill / Model
            配置不会污染正在执行的轮次。
          </p>
        </CardContent>
      </Card>

      <Card data-testid="playground-loaded-skills-card">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            <span className="flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
              已加载 Skills
            </span>
            <Badge>
              {(latestAssistantMsg?.loadedSkills ?? selectedAgent?.skillIds ?? []).length}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(selectedAgent?.skillIds ?? []).length === 0 ? (
            <div className="text-[var(--muted-foreground)]">该 Agent 未绑定任何 Skill。</div>
          ) : (
            (selectedAgent?.skillIds ?? []).map((sid) => {
              const full = skillMap.get(sid);
              const open = expandedSkillId === sid;
              return (
                <div
                  key={sid}
                  className="rounded-md border border-[var(--border)] bg-[var(--card)]"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSkill(sid)}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-[var(--muted)]/30"
                  >
                    <span className="truncate font-medium text-[var(--foreground)]">
                      {full?.name ?? sid}
                    </span>
                    <Badge variant="primary" className="shrink-0 text-[10px]">
                      {full?.version ?? 'v1'}
                    </Badge>
                  </button>
                  {open && full && (
                    <div className="border-t border-[var(--border)] p-2.5">
                      <MarkdownContent content={full.content} className="text-xs" />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <Card data-testid="playground-tools-inspector-card">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            <span className="flex items-center gap-2">
              <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
              授权工具与调用追踪
            </span>
            <Badge>{allToolTraces.length} 次调用</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div>
            <div className="mb-1.5 text-[11px] text-[var(--muted-foreground)]">
              当前已授权 Tools
            </div>
            {(selectedAgent?.allowedToolNames ?? []).length === 0 ? (
              <div className="text-[var(--muted-foreground)]">未授权任何业务工具</div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {(selectedAgent?.allowedToolNames ?? []).map((t) => (
                  <Badge key={t} className="font-mono text-[10px]">
                    {t}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          {allToolTraces.length > 0 && (
            <>
              <Separator />
              <div className="space-y-1.5">
                <div className="text-[11px] text-[var(--muted-foreground)]">本会话调用记录</div>
                <ToolCallList tools={toDiagnosticToolItems(allToolTraces)} mode="diagnostic" />
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
