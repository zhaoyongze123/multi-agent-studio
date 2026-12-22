/**
 * Native 系统内置工作流 DSL 构造辅助（仅被 assets/native/workflows 下的系统资产引用）。
 */

export const START_INPUTS = [
  {
    key: 'requirement',
    type: 'string',
    required: true,
    description: '用户业务需求描述（分析目标、研究主题或文档处理要求）',
  },
  {
    key: 'attachments',
    type: 'array',
    required: false,
    description: '平台自动注入的会话附件引用（Excel/CSV/PDF/DOCX 等），无需手动填写',
  },
];

export function startNode() {
  return {
    id: 'nd_start',
    type: 'start',
    label: '提交任务',
    config: {
      trigger: 'chat',
      inputs: START_INPUTS,
    },
  };
}

export function agentNode({
  id,
  label,
  agentId,
  displayName,
  template,
  refs,
  inputBindings = {},
  artifactBindings = [],
  outputSchema,
  sideEffectLevel = 'read_only',
  timeoutMs = 120_000,
}) {
  return {
    id,
    type: 'agent',
    label,
    config: {
      agentRef: { workbenchAgentId: agentId, displayName: displayName ?? label },
      instructionTemplate: { kind: 'template', template, refs },
      inputBindings,
      artifactBindings,
      outputSchema,
      outputExtraction: 'native_json',
      sessionPolicy: {
        mode: 'new_per_attempt',
        concurrencyMode: 'queue',
        isolationBoundary: 'run',
      },
      executionPolicy: {
        timeoutMs,
        retry: {
          maxAttempts: 2,
          backoff: 'fixed',
          initialDelayMs: 500,
          retryOn: ['timeout', 'network'],
        },
        onError: 'fail_workflow',
        sideEffectLevel,
      },
    },
  };
}

export function endNode({ outputs, deliverArtifacts }) {
  return {
    id: 'nd_end',
    type: 'end',
    label: '流程结束',
    config: { outputs, deliverArtifacts },
  };
}

export function coordinatorNode() {
  return agentNode({
    id: 'nd_coordinator',
    label: '主 Agent · 需求理解',
    agentId: 'agent_chief_coordinator',
    displayName: '主 Agent · 任务协调',
    template:
      '请理解用户需求：「{{start.requirement}}」。若工作区 inputs/ 中存在附件，先调用 list_directory 确认真实文件名，不猜测文件。明确任务目标、交付物、附件清单与执行步骤。最终只输出 JSON：{"objective": string, "deliverables": string[], "fileNames": string[], "steps": string[]}。',
    refs: [
      { token: 'start.requirement', ref: { kind: 'ref', scope: 'start', path: ['requirement'] } },
    ],
    inputBindings: {
      requirement: { kind: 'ref', scope: 'start', path: ['requirement'] },
    },
    artifactBindings: [{ kind: 'ref', scope: 'start', path: ['attachments'] }],
    outputSchema: [
      {
        key: 'objective',
        type: 'string',
        required: true,
        description: '任务目标',
        presentation: { label: '任务目标', importance: 'standard', visibility: 'business' },
      },
      {
        key: 'deliverables',
        type: 'array',
        required: true,
        description: '交付物清单',
        presentation: { label: '交付物', importance: 'standard', visibility: 'business' },
      },
      {
        key: 'fileNames',
        type: 'array',
        required: true,
        description: '输入附件文件名清单',
        presentation: { label: '输入文件', importance: 'detail', visibility: 'business' },
      },
      {
        key: 'steps',
        type: 'array',
        required: true,
        description: '执行步骤',
        presentation: { label: '执行步骤', importance: 'detail', visibility: 'business' },
      },
    ],
  });
}

export function outputField(key, type, description, label, extra = {}) {
  return {
    key,
    type,
    required: true,
    description,
    presentation: { label, importance: 'standard', visibility: 'business', ...extra },
  };
}
