const AGENT_SOURCE_LABELS: Record<string, string> = {
  native: 'Native',
  workbench: 'Workbench',
  'workbench-pending': 'Workbench（待同步）',
  cached: 'Sandbox 缓存',
  a2a: 'A2A',
};

/**
 * Agent 目录只读发现的来源标识：显式区分 Native / Workbench / A2A，
 * 避免在 UI 上把不同 Provider 的 Agent 混为同一来源。
 */
export function getAgentSourceLabel(source: string): string {
  return AGENT_SOURCE_LABELS[source] ?? source;
}
