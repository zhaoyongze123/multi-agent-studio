import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '../components/composite/EmptyState.tsx';
import { ErrorState } from '../components/composite/ErrorState.tsx';
import { FormDialog } from '../components/composite/FormDialog.tsx';
import { FormDrawer } from '../components/composite/FormDrawer.tsx';
import { StatusBadge } from '../components/composite/StatusBadge.tsx';
import { ContentLayout } from '../components/layout/ContentLayout.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input } from '../components/ui/input.tsx';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { Textarea } from '../components/ui/textarea.tsx';
import { studioApi, type AgentItem } from '../lib/api.ts';

export function AgentsPage() {
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [selectedAgent, setSelectedAgent] = useState<AgentItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [agentId, setAgentId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('deepseek-chat');
  const [systemPrompt, setSystemPrompt] = useState(
    '你是企业多智能体协作平台中的专业助手，请根据任务指令给出清晰、准确的中文结果。',
  );
  const [temperature, setTemperature] = useState('0.3');
  const [maxTokens, setMaxTokens] = useState('2048');

  const agentsQuery = useQuery({ queryKey: ['agents'], queryFn: studioApi.listAgents });

  const handleCreateLlmAgent = async () => {
    if (!agentId.trim() || !name.trim()) {
      toast.error('请填写 Agent ID 和名称');
      return;
    }
    setCreating(true);
    try {
      await studioApi.createLlmAgent({
        agentId: agentId.trim(),
        name: name.trim(),
        description: description.trim() || undefined,
        baseUrl: baseUrl.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
        model: model.trim() || 'deepseek-chat',
        systemPrompt,
        temperature: Number.isFinite(Number(temperature)) ? Number(temperature) : 0.3,
        maxTokens: Number.isFinite(Number(maxTokens)) ? Number(maxTokens) : 2048,
      });
      toast.success(`已创建 LLM Agent「${name.trim()}」`);
      setCreateOpen(false);
      setAgentId('');
      setName('');
      setDescription('');
      setApiKey('');
      await queryClient.invalidateQueries({ queryKey: ['agents'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '创建 LLM Agent 失败');
    } finally {
      setCreating(false);
    }
  };

  const filtered = (agentsQuery.data?.agents ?? []).filter((ag) => {
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.agentId.toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q)
    );
  });

  return (
    <ContentLayout
      title="Agent 资源库"
      actions={
        <div className="flex items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索 Agent 名称或能力..."
              className="pl-8"
            />
          </div>
          <Button
            type="button"
            size="sm"
            data-testid="create-llm-agent-btn"
            onClick={() => setCreateOpen(true)}
            className="gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            新建 LLM Agent
          </Button>
        </div>
      }
    >
      {agentsQuery.isError && (
        <ErrorState error={agentsQuery.error} onRetry={() => void agentsQuery.refetch()} />
      )}

      {agentsQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Bot className="h-6 w-6" />} title="未找到匹配的 Agent" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {filtered.map((ag) => (
            <Card
              key={ag.agentId}
              data-testid={`agent-card-${ag.agentId}`}
              className="cursor-pointer transition-colors hover:border-[var(--primary)]/50"
              onClick={() => setSelectedAgent(ag)}
            >
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>{ag.name}</span>
                  <StatusBadge status="connected" label={ag.source} />
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--muted-foreground)]">
                  <span>{ag.agentId}</span>
                  {ag.model && <Badge>{ag.model}</Badge>}
                </div>
                <p className="text-[var(--muted-foreground)]">{ag.description}</p>
                <div className="flex flex-wrap gap-1">
                  {(ag.capabilities ?? []).map((cap) => (
                    <Badge key={cap}>{cap}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <FormDrawer
        open={Boolean(selectedAgent)}
        onOpenChange={(open) => {
          if (!open) setSelectedAgent(null);
        }}
        title={selectedAgent?.name ?? ''}
        subtitle={selectedAgent ? `Agent ID: ${selectedAgent.agentId}` : undefined}
      >
        {selectedAgent && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted-foreground)]">来源适配器</span>
              <StatusBadge status="connected" label={selectedAgent.source} />
            </div>
            <div>
              <div className="mb-1 font-medium">能力描述</div>
              <p className="text-[var(--muted-foreground)]">{selectedAgent.description}</p>
            </div>
            <div>
              <div className="mb-1.5 font-medium">声明技能 / Capabilities</div>
              <div className="flex flex-wrap gap-1.5">
                {(selectedAgent.capabilities ?? []).map((cap) => (
                  <Badge key={cap}>{cap}</Badge>
                ))}
              </div>
            </div>
            {selectedAgent.model && (
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted-foreground)]">接入模型</span>
                <Badge>{selectedAgent.model}</Badge>
              </div>
            )}
            {selectedAgent.systemPrompt && (
              <div>
                <div className="mb-1.5 font-medium">预设能力与系统提示词（System Prompt）</div>
                <div className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-relaxed text-[var(--foreground)]">
                  {selectedAgent.systemPrompt}
                </div>
              </div>
            )}
            <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-3 text-[11px] text-[var(--muted-foreground)]">
              模型与系统提示词由 A2A / Workbench Agent 服务托管，Studio 可在编排节点中注入业务交接指令并直接测试运行。
            </div>
          </div>
        )}
      </FormDrawer>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="新建 LLM Agent（A2A 接入）"
        description="配置 DeepSeek / OpenAI 兼容模型与系统提示词，立即通过 A2A 协议供 Studio 编排调用。"
        submitLabel={creating ? '创建中...' : '保存并注册'}
        submitting={creating}
        submitTestId="submit-llm-agent-btn"
        onSubmit={() => void handleCreateLlmAgent()}
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="llm-agent-id" className="text-xs font-medium">Agent ID</label>
              <Input
                id="llm-agent-id"
                data-testid="llm-agent-id-input"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
                placeholder="如 deepseek-analyst"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="llm-agent-name" className="text-xs font-medium">显示名称</label>
              <Input
                id="llm-agent-name"
                data-testid="llm-agent-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如 DeepSeek 业务分析助手"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="llm-agent-desc" className="text-xs font-medium">能力描述</label>
            <Input
              id="llm-agent-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="简要描述该 Agent 负责的业务任务"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="llm-base-url" className="text-xs font-medium">API Base URL</label>
              <Input
                id="llm-base-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.deepseek.com"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">模型名称</label>
              <Select value={model} onValueChange={setModel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deepseek-chat">deepseek-chat</SelectItem>
                  <SelectItem value="deepseek-reasoner">deepseek-reasoner</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="llm-api-key" className="text-xs font-medium">API Key（留空则使用服务端环境变量）</label>
            <Input
              id="llm-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-...（仅内存运行，不落库）"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="llm-system-prompt" className="text-xs font-medium">系统提示词（System Prompt）</label>
            <Textarea
              id="llm-system-prompt"
              data-testid="llm-system-prompt-input"
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="llm-temp" className="text-xs font-medium">Temperature</label>
              <Input
                id="llm-temp"
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={temperature}
                onChange={(e) => setTemperature(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="llm-max-tokens" className="text-xs font-medium">Max Tokens</label>
              <Input
                id="llm-max-tokens"
                type="number"
                min="64"
                max="8192"
                value={maxTokens}
                onChange={(e) => setMaxTokens(e.target.value)}
              />
            </div>
          </div>
        </div>
      </FormDialog>
    </ContentLayout>
  );
}
