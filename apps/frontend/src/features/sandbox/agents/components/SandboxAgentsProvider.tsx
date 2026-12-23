import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ModelDefinitionDto } from '@studio/contracts';
import type {
  SandboxAgentConfigDto,
  SandboxConnectorDto,
  SandboxSkillDto,
  SandboxToolDefinitionDto,
} from '../../api';
import { resolveAgentStatus } from '../adapters';
import {
  useSandboxAgentsQuery,
  useSandboxConnectorsQuery,
  useSandboxModelsQuery,
  useSandboxSkillsQuery,
  type AgentLifecycleAction,
} from '../queries';
import type { AgentFormValues, AgentStatusFilter } from '../schema';
import { useAgentActions } from './useAgentActions';
import { useAgentForm } from './useAgentForm';

interface SandboxAgentsContextValue {
  agentsQuery: ReturnType<typeof useSandboxAgentsQuery>;
  agents: SandboxAgentConfigDto[];
  models: ModelDefinitionDto[];
  skills: SandboxSkillDto[];
  connectors: SandboxConnectorDto[];
  modelMap: Map<string, ModelDefinitionDto>;
  selectedModel: ModelDefinitionDto | undefined;
  availableToolsForSelectedConnectors: Array<SandboxToolDefinitionDto & { connectorName: string }>;
  keyword: string;
  setKeyword: (keyword: string) => void;
  statusFilter: AgentStatusFilter;
  setStatusFilter: (filter: AgentStatusFilter) => void;
  filtered: SandboxAgentConfigDto[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  editing: SandboxAgentConfigDto | null;
  deleteTarget: SandboxAgentConfigDto | null;
  setDeleteTarget: (agent: SandboxAgentConfigDto | null) => void;
  values: AgentFormValues;
  setField: <K extends keyof AgentFormValues>(key: K, value: AgentFormValues[K]) => void;
  toggleSkill: (id: string) => void;
  toggleConnector: (id: string) => void;
  toggleTool: (toolName: string) => void;
  addSuggestedPrompt: () => void;
  removeSuggestedPrompt: (index: number) => void;
  openCreate: () => void;
  openEdit: (agent: SandboxAgentConfigDto, initialTab?: string) => void;
  saving: boolean;
  lifecycleBusy: boolean;
  deleting: boolean;
  handleSave: () => Promise<void>;
  handlePublishAgent: () => Promise<void>;
  handleLifecycle: (agent: SandboxAgentConfigDto, action: AgentLifecycleAction) => Promise<void>;
  handleDelete: () => Promise<void>;
}

const SandboxAgentsContext = createContext<SandboxAgentsContextValue | null>(null);

/**
 * Sandbox Agent 页面状态容器：集中持有查询、筛选、抽屉/表单状态与业务操作，
 * 供工具栏、状态筛选、卡片网格、编辑抽屉与删除确认框消费。
 */
export function SandboxAgentsProvider({ children }: { children: ReactNode }) {
  const agentsQuery = useSandboxAgentsQuery();
  const modelsQuery = useSandboxModelsQuery();
  const skillsQuery = useSandboxSkillsQuery();
  const connectorsQuery = useSandboxConnectorsQuery();

  const models = modelsQuery.data?.models ?? [];
  const skills = skillsQuery.data?.skills ?? [];
  const connectors = connectorsQuery.data?.connectors ?? [];
  const agents = agentsQuery.data?.agents ?? [];

  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<AgentStatusFilter>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('basic');
  const [editing, setEditing] = useState<SandboxAgentConfigDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SandboxAgentConfigDto | null>(null);

  const form = useAgentForm(connectors);
  const actions = useAgentActions({
    models,
    editing,
    setEditing,
    form,
    setDrawerOpen,
    setActiveTab,
    deleteTarget,
    setDeleteTarget,
  });

  const modelMap = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const selectedModel = modelMap.get(form.values.modelConfigId);

  const availableToolsForSelectedConnectors = useMemo(() => {
    const selectedSet = new Set(form.values.connectorIds);
    return connectors
      .filter((c) => selectedSet.has(c.id))
      .flatMap((c) => c.tools.map((tool) => ({ ...tool, connectorName: c.name })));
  }, [connectors, form.values.connectorIds]);

  const filtered = agents.filter((ag) => {
    const st = resolveAgentStatus(ag);
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    const q = keyword.trim().toLowerCase();
    if (!q) return true;
    return (
      ag.name.toLowerCase().includes(q) ||
      ag.id.toLowerCase().includes(q) ||
      (ag.summary ?? '').toLowerCase().includes(q) ||
      ag.description.toLowerCase().includes(q) ||
      (ag.category ?? '').toLowerCase().includes(q)
    );
  });

  const value: SandboxAgentsContextValue = {
    agentsQuery,
    agents,
    models,
    skills,
    connectors,
    modelMap,
    selectedModel,
    availableToolsForSelectedConnectors,
    keyword,
    setKeyword,
    statusFilter,
    setStatusFilter,
    filtered,
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    editing,
    deleteTarget,
    setDeleteTarget,
    values: form.values,
    setField: form.setField,
    toggleSkill: form.toggleSkill,
    toggleConnector: form.toggleConnector,
    toggleTool: form.toggleTool,
    addSuggestedPrompt: form.addSuggestedPrompt,
    removeSuggestedPrompt: form.removeSuggestedPrompt,
    openCreate: actions.openCreate,
    openEdit: actions.openEdit,
    saving: actions.saving,
    lifecycleBusy: actions.lifecycleBusy,
    deleting: actions.deleting,
    handleSave: actions.handleSave,
    handlePublishAgent: actions.handlePublishAgent,
    handleLifecycle: actions.handleLifecycle,
    handleDelete: actions.handleDelete,
  };

  return <SandboxAgentsContext.Provider value={value}>{children}</SandboxAgentsContext.Provider>;
}

export function useSandboxAgents(): SandboxAgentsContextValue {
  const context = useContext(SandboxAgentsContext);
  if (!context) {
    throw new Error('useSandboxAgents 必须在 SandboxAgentsProvider 内使用');
  }
  return context;
}
