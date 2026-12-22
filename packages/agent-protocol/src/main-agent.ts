import type { ContextReference, MessageIntent, ModelRuntimeOptionsDto } from '@studio/contracts';
import { resolveWorkflowInputs, type VariableDef, type WorkflowDSL } from '@studio/workflow-dsl';

export interface ConversationToolDefinition {
  name: string;
  description: string;
  parametersSchema: Record<string, unknown>;
  kind: 'workflow_start' | 'workflow_read' | 'workflow_control' | 'human_input' | 'attachment_read';
  workflowId?: string;
  workflowName?: string;
}

/**
 * 交给主 Agent 的会话附件资源引用。
 * 仅包含元数据与文本预览，不包含完整二进制内容，避免 Base64 挤占模型上下文。
 */
export interface MainAgentAttachmentContext {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewText: string;
  /** 仅当当前模型启用视觉能力时，由后端安全注入图片的 Data URL */
  imageDataUrl?: string;
}

export interface ConversationRunDigest {
  runId: string;
  workflowId: string;
  workflowName: string;
  status: string;
  startedAt: string;
  finishedAt?: string | null;
  summaryText?: string;
  keyOutputs?: Record<string, unknown>;
  artifactNames: string[];
  pendingHumanTasks: Array<{
    taskId: string;
    nodeId: string;
    nodeLabel: string;
    prompt: string;
  }>;
}

export interface MainAgentHistoryMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string;
  runId?: string | null;
}

export interface MainAgentTurnRequest {
  idempotencyKey: string;
  conversationId: string;
  agentRef: string;
  sessionCode?: string | null;
  systemInstruction: string;
  history: MainAgentHistoryMessage[];
  runDigests: ConversationRunDigest[];
  tools: ConversationToolDefinition[];
  attachments?: MainAgentAttachmentContext[];
  /** 经服务端校验后的引用上下文（消息片段/产物/执行记录/附件） */
  references?: ContextReference[];
  /** 本条消息的用户操作意图，仅表达目的，不替代后端执行策略 */
  intent?: MessageIntent;
  /** 运行时模型选择与能力参数 */
  modelOptions?: ModelRuntimeOptionsDto;
  /** 服务端解析后的完整模型连接与能力配置（Sandbox 路由直接消费） */
  resolvedModel?: {
    modelId: string;
    baseUrl: string;
    apiKey: string;
    reasoningEffort?: 'low' | 'medium' | 'high';
    enableVision?: boolean;
    capabilities?: {
      vision?: boolean;
      reasoning?: boolean;
      tools?: boolean;
    };
  };
  trigger: 'user_message' | 'workflow_wakeup';
  wakeupContext?: {
    runId: string;
    eventType: 'workflow.completed' | 'workflow.failed' | 'workflow.cancelled' | 'human_task.created';
    seq: number;
  };
  /** 服务端注入的 Native 运行时上下文（仅 Native 适配器消费，其他适配器忽略） */
  nativeContext?: {
    /** 附件等输入，由 Native 执行器写入隔离工作区 inputs/ 供文件系统与文档工具读取 */
    workspaceInputs?: Array<{
      name: string;
      contentBase64?: string;
      contentText?: string;
    }>;
  };
}

export type MainAgentStreamEvent =
  | { type: 'session'; sessionCode: string }
  | { type: 'text_delta'; text: string }
  | {
      type: 'tool_call_requested';
      callId: string;
      toolName: string;
      args: Record<string, unknown>;
    }
  | {
      type: 'tool_call_resolved';
      callId: string;
      toolName: string;
      result: Record<string, unknown>;
      runId?: string;
    }
  | { type: 'done'; finalText: string }
  | { type: 'error'; message: string };

export interface MainAgentToolExecutor {
  execute(
    callId: string,
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<{ result: Record<string, unknown>; runId?: string }>;
}

export interface MainAgentTurnResult {
  sessionCode?: string;
  finalText: string;
  triggeredRunIds: string[];
  toolCalls: Array<{
    callId: string;
    toolName: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
    runId?: string;
  }>;
  interactionRequired?: boolean;
  /** 主 Agent 在同一次推理中生成的结构化追问（可为空数组） */
  followups?: string[];
  usage?: import('./index.js').AgentUsageMetrics;
  protocolDiagnostics?: import('./protocol-stream-sanitizer.js').ProtocolLeakDiagnostics;
  /** 主 Agent 在工作区 outputs/ 中真实生成的交付文件（由会话服务登记为助手消息附件） */
  outputs?: Array<{
    name: string;
    mimeType: string;
    sizeBytes: number;
    contentBase64?: string;
    contentText?: string;
  }>;
}

export interface MainAgentAdapter {
  readonly source: 'native' | 'workbench' | 'test-sdk';
  runTurn(
    request: MainAgentTurnRequest,
    toolExecutor: MainAgentToolExecutor,
    onEvent?: (event: MainAgentStreamEvent) => Promise<void> | void,
    signal?: AbortSignal,
  ): Promise<MainAgentTurnResult>;
}

function variableTypeToJsonSchema(def: VariableDef): Record<string, unknown> {
  if (def.jsonSchema && typeof def.jsonSchema === 'object') {
    return {
      ...def.jsonSchema,
      ...(def.description ? { description: def.description } : {}),
    };
  }
  switch (def.type) {
    case 'number':
      return { type: 'number', description: def.description ?? def.presentation?.label ?? def.key };
    case 'boolean':
      return {
        type: 'boolean',
        description: def.description ?? def.presentation?.label ?? def.key,
      };
    case 'array':
      return {
        type: 'array',
        items: { type: 'string' },
        description: def.description ?? def.presentation?.label ?? def.key,
      };
    case 'object':
      return {
        type: 'object',
        additionalProperties: true,
        description: def.description ?? def.presentation?.label ?? def.key,
      };
    case 'string':
    case 'file_ref':
    case 'artifact_ref':
    default:
      return {
        type: 'string',
        description: def.description ?? def.presentation?.label ?? def.key,
      };
  }
}

export function sanitizeWorkflowToolName(workflowId: string, alias?: string): string {
  const raw = (alias?.trim() || `start_workflow_${workflowId}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return raw.slice(0, 64) || 'start_workflow';
}

export function extractStartInputSchema(dsl: WorkflowDSL): VariableDef[] {
  return resolveWorkflowInputs(dsl);
}

/**
 * Derive a standard Function Calling tool definition directly from a published Workflow DSL.
 * Single Source of Truth: never duplicate tool input schemas manually.
 */
export function compileWorkflowToToolDefinition(params: {
  workflowId: string;
  workflowName: string;
  workflowDescription?: string;
  dsl: WorkflowDSL;
  toolAlias?: string;
  toolDescription?: string;
}): ConversationToolDefinition {
  const inputSchema = extractStartInputSchema(params.dsl);
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const field of inputSchema) {
    properties[field.key] = variableTypeToJsonSchema(field);
    if (field.required) {
      required.push(field.key);
    }
  }

  // Always allow passing a natural-language task brief for context
  if (!properties.requirement) {
    properties.requirement = {
      type: 'string',
      description: '用户的原始业务任务需求摘要',
    };
  }

  return {
    name: sanitizeWorkflowToolName(params.workflowId, params.toolAlias),
    description:
      params.toolDescription?.trim() ||
      `异步启动已发布工作流「${params.workflowName}」：${params.workflowDescription || params.dsl.meta.description || '执行企业多智能体协作流程'}。调用后立即返回 runId，不阻塞对话。`,
    parametersSchema: {
      type: 'object',
      properties,
      required,
      additionalProperties: true,
    },
    kind: 'workflow_start',
    workflowId: params.workflowId,
    workflowName: params.workflowName,
  };
}

export interface WorkflowToolArgValidation {
  ok: boolean;
  normalizedArgs: Record<string, unknown>;
  missingFields: Array<{ key: string; label: string; description?: string }>;
  invalidFields: Array<{ key: string; expected: string; received: string }>;
}

/**
 * Validate model-provided tool arguments against the Workflow start node inputSchema.
 * Prevents hallucinated or omitted mandatory parameters before launching a Run.
 */
export function validateWorkflowToolArgs(
  dsl: WorkflowDSL,
  rawArgs: Record<string, unknown>,
  defaultValues?: Record<string, unknown>,
): WorkflowToolArgValidation {
  const inputSchema = extractStartInputSchema(dsl);
  const normalizedArgs: Record<string, unknown> = {
    ...(defaultValues ?? {}),
    ...rawArgs,
  };
  const missingFields: WorkflowToolArgValidation['missingFields'] = [];
  const invalidFields: WorkflowToolArgValidation['invalidFields'] = [];

  for (const field of inputSchema) {
    let val = normalizedArgs[field.key];
    const isEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim().length === 0);

    // 字段缺省时按输入定义填充默认值，再参与必填与类型校验
    if (isEmpty && field.defaultValue !== undefined) {
      val = field.defaultValue;
      normalizedArgs[field.key] = val;
    }

    const stillEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim().length === 0);

    if (stillEmpty) {
      if (field.required) {
        missingFields.push({
          key: field.key,
          label: field.presentation?.label || field.key,
          description: field.description,
        });
      }
      continue;
    }

    if (field.type === 'number') {
      const coerced = typeof val === 'number' ? val : Number(val);
      if (!Number.isFinite(coerced)) {
        invalidFields.push({ key: field.key, expected: 'number', received: typeof val });
      } else {
        normalizedArgs[field.key] = coerced;
      }
    } else if (field.type === 'boolean') {
      if (typeof val === 'boolean') {
        normalizedArgs[field.key] = val;
      } else if (val === 'true' || val === 'false') {
        normalizedArgs[field.key] = val === 'true';
      } else {
        invalidFields.push({ key: field.key, expected: 'boolean', received: typeof val });
      }
    } else if (field.type === 'string' && typeof val === 'string') {
      normalizedArgs[field.key] = val.trim();
    }
  }

  return {
    ok: missingFields.length === 0 && invalidFields.length === 0,
    normalizedArgs,
    missingFields,
    invalidFields,
  };
}

export function buildStandardWorkflowLifecycleTools(): ConversationToolDefinition[] {
  return [
    {
      name: 'get_workflow_status',
      description: '查询指定 Workflow Run 的当前执行状态、活跃节点与待处理人工审批任务。',
      kind: 'workflow_read',
      parametersSchema: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: 'Workflow Run ID（如 run_xxxx）' },
        },
        required: ['runId'],
      },
    },
    {
      name: 'get_workflow_result',
      description: '读取指定 Workflow Run 的最终业务结果、各阶段结构化输出与交付产物摘要。',
      kind: 'workflow_read',
      parametersSchema: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: 'Workflow Run ID' },
        },
        required: ['runId'],
      },
    },
    {
      name: 'get_workflow_node_detail',
      description:
        '按需下钻查询某次 Workflow Run 中指定节点（或全部关键节点）各轮次的工具调用、输出文本、结构化指标和返工原因，用于回答用户的深度追问。',
      kind: 'workflow_read',
      parametersSchema: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: 'Workflow Run ID' },
          nodeId: {
            type: 'string',
            description: '可选节点 ID；省略时返回该 Run 全部关键节点各轮次明细',
          },
        },
        required: ['runId'],
      },
    },
    {
      name: 'cancel_workflow',
      description: '取消当前正在执行或等待中的 Workflow Run。',
      kind: 'workflow_control',
      parametersSchema: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: '要取消的 Workflow Run ID' },
        },
        required: ['runId'],
      },
    },
    {
      name: 'provide_human_input',
      description: '代表用户向等待人工处理的任务（human_task）提交审批结论与备注并恢复工作流。',
      kind: 'human_input',
      parametersSchema: {
        type: 'object',
        properties: {
          taskId: { type: 'string', description: '待处理人工任务 ID（如 htask_xxxx）' },
          approved: { type: 'boolean', description: '是否同意/放行（true=通过，false=驳回）' },
          comment: { type: 'string', description: '审批说明或处理意见' },
        },
        required: ['taskId', 'approved'],
      },
    },
  ];
}
