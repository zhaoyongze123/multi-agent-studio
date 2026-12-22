import { FormDrawer } from '@/components/composite/FormDrawer';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatFullTimestamp } from '@/lib/format-time';
import { resolveAgentStatus } from '../adapters';
import { isAgentFormReady } from '../schema';
import { AgentBasicTab } from './AgentBasicTab';
import { AgentModelTab } from './AgentModelTab';
import { AgentPlaygroundTab } from './AgentPlaygroundTab';
import { AgentPromptTab } from './AgentPromptTab';
import { AgentToolsTab } from './AgentToolsTab';
import { AgentVersionsTab } from './AgentVersionsTab';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 6-Tab Agent 生命周期编辑抽屉：头部元信息、Tab 容器与底部保存操作 */
export function AgentEditorDrawer() {
  const {
    drawerOpen,
    setDrawerOpen,
    editing,
    activeTab,
    setActiveTab,
    values,
    saving,
    lifecycleBusy,
    handleSave,
  } = useSandboxAgents();

  return (
    <FormDrawer
      open={drawerOpen}
      onOpenChange={setDrawerOpen}
      className="w-full max-w-2xl sm:max-w-2xl"
      title={editing ? `Agent 配置 · ${editing.name}` : '新建 Sandbox Agent'}
      subtitle={
        editing ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={resolveAgentStatus(editing)} />
            <span className="font-mono">v{editing.publishedVersion ?? editing.version ?? 1}</span>
            {editing.hasUnpublishedChanges && (
              <span className="font-medium text-[var(--warning)]">有未发布变更</span>
            )}
            <span>更新于 {formatFullTimestamp(editing.updatedAt)}</span>
          </div>
        ) : (
          '执行前自动捕获不可变配置与身份快照；历史记录不受后续编辑影响。'
        )
      }
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div className="text-[11px] text-[var(--muted-foreground)]">
            {editing ? '修改配置不会影响正在运行的任务与历史执行快照' : '保存后可随时在版本页发布'}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving || lifecycleBusy}
              onClick={() => setDrawerOpen(false)}
            >
              关闭
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="sandbox-save-agent-btn"
              disabled={saving || lifecycleBusy || !isAgentFormReady(values)}
              onClick={() => void handleSave()}
            >
              {saving ? '保存中...' : editing ? '保存草稿' : '创建草稿 Agent'}
            </Button>
          </div>
        </div>
      }
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[var(--muted)]/50 p-1">
          <TabsTrigger value="basic" data-testid="agent-tab-basic" className="px-2.5 text-xs">
            基础信息
          </TabsTrigger>
          <TabsTrigger value="model" data-testid="agent-tab-model" className="px-2.5 text-xs">
            模型配置
          </TabsTrigger>
          <TabsTrigger value="prompt" data-testid="agent-tab-prompt" className="px-2.5 text-xs">
            指令与 Skills
          </TabsTrigger>
          <TabsTrigger value="tools" data-testid="agent-tab-tools" className="px-2.5 text-xs">
            工具授权
          </TabsTrigger>
          <TabsTrigger
            value="playground"
            data-testid="agent-tab-playground"
            className="px-2.5 text-xs"
          >
            Playground
          </TabsTrigger>
          <TabsTrigger value="versions" data-testid="agent-tab-versions" className="px-2.5 text-xs">
            版本与发布
          </TabsTrigger>
        </TabsList>

        <TabsContent value="basic" className="space-y-4 text-xs">
          <AgentBasicTab />
        </TabsContent>
        <TabsContent value="model" className="space-y-4 text-xs">
          <AgentModelTab />
        </TabsContent>
        <TabsContent value="prompt" className="space-y-4 text-xs">
          <AgentPromptTab />
        </TabsContent>
        <TabsContent value="tools" className="space-y-4 text-xs">
          <AgentToolsTab />
        </TabsContent>
        <TabsContent value="playground" className="space-y-4 text-xs">
          <AgentPlaygroundTab />
        </TabsContent>
        <TabsContent value="versions" className="space-y-4 text-xs">
          <AgentVersionsTab />
        </TabsContent>
      </Tabs>
    </FormDrawer>
  );
}
