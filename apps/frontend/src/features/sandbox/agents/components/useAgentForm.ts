import { useCallback, useState } from 'react';
import type { SandboxAgentConfigDto, SandboxConnectorDto } from '../../api';
import { toAgentFormValues } from '../adapters';
import { createDefaultAgentFormValues, type AgentFormValues } from '../schema';

export interface AgentFormController {
  values: AgentFormValues;
  setField: <K extends keyof AgentFormValues>(key: K, value: AgentFormValues[K]) => void;
  toggleSkill: (id: string) => void;
  toggleConnector: (id: string) => void;
  toggleTool: (toolName: string) => void;
  addSuggestedPrompt: () => void;
  removeSuggestedPrompt: (index: number) => void;
  resetForCreate: (defaultModelId: string) => void;
  resetForEdit: (agent: SandboxAgentConfigDto) => void;
}

/** Agent 编辑表单状态：统一管理 6 个 Tab 的受控字段、联动勾选与新建/编辑回填 */
export function useAgentForm(connectors: SandboxConnectorDto[]): AgentFormController {
  const [values, setValues] = useState<AgentFormValues>(() => createDefaultAgentFormValues(''));

  const setField = useCallback(
    <K extends keyof AgentFormValues>(key: K, value: AgentFormValues[K]) => {
      setValues((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  function resetForCreate(defaultModelId: string) {
    setValues(createDefaultAgentFormValues(defaultModelId));
  }

  function resetForEdit(agent: SandboxAgentConfigDto) {
    setValues(toAgentFormValues(agent));
  }

  function toggleSkill(id: string) {
    setValues((prev) => ({
      ...prev,
      skillIds: prev.skillIds.includes(id)
        ? prev.skillIds.filter((x) => x !== id)
        : [...prev.skillIds, id],
    }));
  }

  // 取消勾选 Connector 时同步剔除其下已授权的工具，避免残留无效授权
  function toggleConnector(id: string) {
    setValues((prev) => {
      const connectorIds = prev.connectorIds.includes(id)
        ? prev.connectorIds.filter((x) => x !== id)
        : [...prev.connectorIds, id];
      const allowedSet = new Set(
        connectors
          .filter((c) => connectorIds.includes(c.id))
          .flatMap((c) => c.tools.map((t) => t.name)),
      );
      return {
        ...prev,
        connectorIds,
        allowedToolNames: prev.allowedToolNames.filter((t) => allowedSet.has(t)),
      };
    });
  }

  function toggleTool(toolName: string) {
    setValues((prev) => ({
      ...prev,
      allowedToolNames: prev.allowedToolNames.includes(toolName)
        ? prev.allowedToolNames.filter((x) => x !== toolName)
        : [...prev.allowedToolNames, toolName],
    }));
  }

  function addSuggestedPrompt() {
    const trimmed = values.newPromptText.trim();
    if (!trimmed) return;
    setValues((prev) => ({
      ...prev,
      suggestedPrompts: prev.suggestedPrompts.includes(trimmed)
        ? prev.suggestedPrompts
        : [...prev.suggestedPrompts, trimmed],
      newPromptText: '',
    }));
  }

  function removeSuggestedPrompt(index: number) {
    setValues((prev) => ({
      ...prev,
      suggestedPrompts: prev.suggestedPrompts.filter((_, i) => i !== index),
    }));
  }

  return {
    values,
    setField,
    toggleSkill,
    toggleConnector,
    toggleTool,
    addSuggestedPrompt,
    removeSuggestedPrompt,
    resetForCreate,
    resetForEdit,
  };
}
