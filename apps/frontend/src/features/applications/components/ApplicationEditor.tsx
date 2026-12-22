import { FormDrawer } from '@/components/composite/FormDrawer';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatFullTimestamp } from '@/lib/format-time';
import type { ApplicationEditorController } from '../hooks/useApplicationEditor';
import { APPLICATION_TABS, canSaveEditorModel } from '../schema';
import { ApplicationFooterActions } from './ApplicationActions';
import { ApplicationVersions } from './ApplicationVersions';
import { BasicInfoForm } from './forms/BasicInfoForm';
import { ExperienceForm } from './forms/ExperienceForm';
import { MainAgentForm } from './forms/MainAgentForm';
import { PermissionForm } from './forms/PermissionForm';
import { WorkflowBindingForm } from './forms/WorkflowBindingForm';

interface ApplicationEditorProps {
  controller: ApplicationEditorController;
}

/** 6-Tab 资源生命周期配置抽屉：仅负责布局与各 Tab 表单/版本管理的装配 */
export function ApplicationEditor({ controller }: ApplicationEditorProps) {
  const {
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    editingApp,
    model,
    updateModel,
    workflows,
    agents,
    agentMap,
    agentsLoaded,
    referenceIssues,
    newPromptText,
    setNewPromptText,
    expandedToolWfId,
    setExpandedToolWfId,
    publishNote,
    setPublishNote,
    saving,
    lifecycleBusy,
    actionContractBusy,
    actionContractPreview,
    changePrimaryWorkflow,
    toggleCapabilityWorkflow,
    toggleAllowedRole,
    addSuggestedPrompt,
    removeSuggestedPrompt,
    updateWorkflowToolConfig,
    handleSaveDraft,
    handlePublishApp,
    handleLifecycleAction,
    handlePreviewExternalActions,
    handlePublishExternalActions,
    setDeleteTarget,
  } = controller;

  return (
    <FormDrawer
      open={drawerOpen}
      onOpenChange={setDrawerOpen}
      className="w-full max-w-2xl sm:max-w-2xl"
      title={editingApp ? `应用配置 · ${editingApp.name}` : '新建应用'}
      subtitle={
        editingApp ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={editingApp.status} />
            <span className="font-mono">
              v{editingApp.publishedAppVersion ?? editingApp.currentVersion ?? 1}
            </span>
            {editingApp.hasUnpublishedChanges && (
              <span className="font-medium text-[var(--warning)]">存在未发布草稿修改</span>
            )}
            <span>更新于 {formatFullTimestamp(editingApp.updatedAt)}</span>
          </div>
        ) : (
          '新应用默认以草稿态创建，完成配置与调试后可发布正式版本。'
        )
      }
      footer={
        <ApplicationFooterActions
          editingApp={editingApp}
          saving={saving}
          lifecycleBusy={lifecycleBusy}
          canSave={canSaveEditorModel(model)}
          onClose={() => setDrawerOpen(false)}
          onSave={() => void handleSaveDraft()}
        />
      }
    >
      {referenceIssues.length > 0 && (
        <div
          data-testid="app-reference-status"
          className="mb-3 space-y-1 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-[11px] text-[var(--warning)]"
        >
          <div className="font-medium">引用状态检查（{referenceIssues.length} 项需处理）</div>
          {referenceIssues.map((issue) => (
            <div key={issue}>· {issue}</div>
          ))}
        </div>
      )}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[var(--muted)]/50 p-1">
          {APPLICATION_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              data-testid={tab.testId}
              className="text-xs"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Tab 1: Basic Info */}
        <TabsContent value="basic" className="space-y-4 text-xs">
          <BasicInfoForm model={model} onChange={updateModel} />
        </TabsContent>

        {/* Tab 2: Main Agent */}
        <TabsContent value="agent" className="space-y-4 text-xs">
          <MainAgentForm
            agents={agents}
            agentMap={agentMap}
            agentsLoaded={agentsLoaded}
            mainAgentId={model.mainAgentId}
            mainAgentPrompt={model.mainAgentPrompt}
            onChange={updateModel}
          />
        </TabsContent>

        {/* Tab 3: Workflow Capabilities */}
        <TabsContent value="workflows" className="space-y-4 text-xs">
          <WorkflowBindingForm
            workflows={workflows}
            workflowId={model.workflowId}
            boundWorkflowIds={model.boundWorkflowIds}
            workflowToolConfigs={model.workflowToolConfigs}
            expandedToolWfId={expandedToolWfId}
            onPrimaryWorkflowChange={changePrimaryWorkflow}
            onToggleWorkflow={toggleCapabilityWorkflow}
            onExpandedToolWfChange={setExpandedToolWfId}
            onToolConfigChange={updateWorkflowToolConfig}
          />
        </TabsContent>

        {/* Tab 4: Chat Experience */}
        <TabsContent value="experience" className="space-y-4 text-xs">
          <ExperienceForm
            welcomeMessage={model.welcomeMessage}
            suggestedPrompts={model.suggestedPrompts}
            newPromptText={newPromptText}
            onWelcomeMessageChange={(welcomeMessage) => updateModel({ welcomeMessage })}
            onNewPromptTextChange={setNewPromptText}
            onAddSuggestedPrompt={addSuggestedPrompt}
            onRemoveSuggestedPrompt={removeSuggestedPrompt}
          />
        </TabsContent>

        {/* Tab 5: Permissions & Visibility */}
        <TabsContent value="permissions" className="space-y-4 text-xs">
          <PermissionForm
            visibility={model.visibility}
            allowedRoles={model.allowedRoles}
            editingApp={editingApp}
            onVisibilityChange={(visibility) => updateModel({ visibility })}
            onToggleRole={toggleAllowedRole}
          />
        </TabsContent>

        {/* Tab 6: Versions & Lifecycle Management */}
        <TabsContent value="versions" className="space-y-4 text-xs">
          <ApplicationVersions
            editingApp={editingApp}
            publishNote={publishNote}
            saving={saving}
            lifecycleBusy={lifecycleBusy}
            actionContractBusy={actionContractBusy}
            actionContractPreview={actionContractPreview}
            onPublishNoteChange={setPublishNote}
            onPublish={() => void handlePublishApp()}
            onPreviewExternalActions={() => void handlePreviewExternalActions()}
            onPublishExternalActions={() => void handlePublishExternalActions()}
            onLifecycleAction={(action) => void handleLifecycleAction(action)}
            onRequestDelete={setDeleteTarget}
          />
        </TabsContent>
      </Tabs>
    </FormDrawer>
  );
}
