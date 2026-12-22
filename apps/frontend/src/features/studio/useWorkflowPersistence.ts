import { useState } from 'react';
import { toast } from 'sonner';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { studioFeatureApi } from './api';
import { useInvalidateWorkflows } from './queries';

/**
 * 流程草稿保存与发布：维护保存/发布中状态与工具栏状态文案，成功后失效工作流列表缓存。
 */
export function useWorkflowPersistence(dsl: WorkflowDSL | null) {
  const invalidateWorkflows = useInvalidateWorkflows();
  const [statusMsg, setStatusMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const handleSave = async () => {
    if (!dsl || saving) return;
    setSaving(true);
    try {
      await studioFeatureApi.saveWorkflow(dsl.workflowId, dsl);
      setStatusMsg('草稿已保存');
      toast.success('草稿已保存');
      await invalidateWorkflows();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存草稿失败');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!dsl || publishing) return;
    setPublishing(true);
    try {
      await studioFeatureApi.saveWorkflow(dsl.workflowId, dsl);
      const res = await studioFeatureApi.publishWorkflow(dsl.workflowId);
      setStatusMsg(`已发布版本 v${res.versionNumber}`);
      toast.success(`已发布版本 v${res.versionNumber}`);
      await invalidateWorkflows();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '发布流程失败');
    } finally {
      setPublishing(false);
    }
  };

  return { statusMsg, saving, publishing, handleSave, handlePublish };
}
