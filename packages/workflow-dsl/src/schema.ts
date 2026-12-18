import { z } from 'zod';

export const ValueTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'object',
  'array',
  'file_ref',
  'artifact_ref',
]);
export type ValueType = z.infer<typeof ValueTypeSchema>;

export const VariableSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
  type: ValueTypeSchema,
  required: z.boolean().optional(),
  description: z.string().max(500).optional(),
  jsonSchema: z.record(z.unknown()).optional(),
  // 业务字段展示元数据：标签、格式与枚举值徽标（由结构化输出驱动，不在前端硬编码业务判断）
  presentation: z
    .object({
      label: z.string().max(120).optional(),
      format: z.enum(['plain', 'percent', 'currency', 'number', 'boolean']).optional(),
      badges: z
        .record(
          z.object({
            label: z.string().min(1).max(80),
            tone: z.enum(['default', 'success', 'warning', 'danger', 'info']),
          }),
        )
        .optional(),
    })
    .optional(),
});
export type VariableDef = z.infer<typeof VariableSchema>;

export const RefBindingSchema = z.object({
  kind: z.literal('ref'),
  scope: z.enum(['start', 'node', 'loop', 'state', 'env']),
  sourceId: z.string().optional(),
  path: z.array(z.string().min(1)).min(1),
});
export type RefBinding = z.infer<typeof RefBindingSchema>;

export const BindingExprSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('literal'),
    value: z.unknown(),
  }),
  RefBindingSchema,
  z.object({
    kind: z.literal('template'),
    template: z.string(),
    refs: z
      .array(
        z.object({
          token: z.string().min(1),
          ref: RefBindingSchema,
        }),
      )
      .default([]),
  }),
  z.object({
    kind: z.literal('expr'),
    lang: z.literal('feel'),
    expression: z.string().min(1).max(1024),
  }),
]);

export type BindingExpr = z.infer<typeof BindingExprSchema>;

export const SessionPolicySchema = z.object({
  mode: z.enum(['new_per_attempt', 'reuse_within_run', 'reuse_by_key', 'inherit_workspace']),
  sessionKeyExpr: BindingExprSchema.optional(),
  concurrencyMode: z.enum(['queue', 'reject', 'fork_ephemeral']).default('queue'),
  isolationBoundary: z.enum(['user', 'run', 'tenant']).default('run'),
});
export type SessionPolicy = z.infer<typeof SessionPolicySchema>;

export const ExecutionPolicySchema = z.object({
  timeoutMs: z.number().int().min(1000).max(3_600_000).default(120_000),
  retry: z
    .object({
      maxAttempts: z.number().int().min(1).max(10).default(1),
      backoff: z.enum(['fixed', 'exponential']).default('exponential'),
      initialDelayMs: z.number().int().min(100).max(60_000).default(1000),
      retryOn: z
        .array(z.enum(['timeout', 'rate_limit', 'network', 'schema_invalid']))
        .default(['timeout', 'network']),
    })
    .default({}),
  onError: z
    .enum(['fail_workflow', 'continue_with_error', 'route_error_edge', 'escalate_human'])
    .default('fail_workflow'),
  sideEffectLevel: z.enum(['read_only', 'mutating', 'external_action']).default('read_only'),
});
export type ExecutionPolicy = z.infer<typeof ExecutionPolicySchema>;

const BaseNodeSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  label: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
});

export const StartNodeSchema = BaseNodeSchema.extend({
  type: z.literal('start'),
  config: z.object({
    trigger: z.enum(['chat', 'form', 'api', 'subflow']).default('chat'),
    inputs: z.array(VariableSchema).default([]),
  }),
});

export const AgentNodeSchema = BaseNodeSchema.extend({
  type: z.literal('agent'),
  config: z.object({
    agentRef: z.object({
      workbenchAgentId: z.string().min(1),
      displayName: z.string().optional(),
    }),
    instructionTemplate: BindingExprSchema,
    inputBindings: z.record(BindingExprSchema).default({}),
    artifactBindings: z.array(BindingExprSchema).default([]),
    outputSchema: z.array(VariableSchema).default([]),
    outputExtraction: z
      .enum(['native_json', 'prompt_enforced', 'post_parse'])
      .default('post_parse'),
    sessionPolicy: SessionPolicySchema.default({
      mode: 'reuse_within_run',
      concurrencyMode: 'queue',
      isolationBoundary: 'run',
    }),
    executionPolicy: ExecutionPolicySchema.default({}),
  }),
});

export const SupervisorNodeSchema = BaseNodeSchema.extend({
  type: z.literal('supervisor'),
  config: z.object({
    supervisorAgentRef: z.object({
      workbenchAgentId: z.string().min(1),
      displayName: z.string().optional(),
    }),
    memberAgents: z.array(
      z.object({
        agentRef: z.object({ workbenchAgentId: z.string().min(1) }),
        roleDesc: z.string().min(1),
        maxCalls: z.number().int().min(1).max(20).optional(),
      }),
    ),
    goalTemplate: BindingExprSchema,
    maxTurns: z.number().int().min(1).max(30).default(8),
    outputSchema: z.array(VariableSchema).default([]),
    executionPolicy: ExecutionPolicySchema.default({}),
  }),
});

export const ConditionNodeSchema = BaseNodeSchema.extend({
  type: z.literal('condition'),
  config: z.object({
    branches: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string().min(1),
          condition: z.object({
            kind: z.literal('expr'),
            lang: z.literal('feel'),
            expression: z.string().min(1).max(1024),
          }),
          priority: z.number().int().default(0),
        }),
      )
      .min(1),
    defaultBranchId: z.string().min(1),
  }),
});

export const ParallelNodeSchema = BaseNodeSchema.extend({
  type: z.literal('parallel'),
  config: z.object({
    branches: z.array(z.string().min(1)).min(1),
    joinPolicy: z.enum(['all', 'any', 'n_of_m']).default('all'),
    joinCount: z.number().int().min(1).optional(),
    failurePolicy: z.enum(['fail_fast', 'collect_partial']).default('fail_fast'),
    mergeStrategy: z.enum(['by_branch_key', 'array']).default('by_branch_key'),
  }),
});

export const LoopNodeSchema = BaseNodeSchema.extend({
  type: z.literal('loop'),
  config: z.object({
    mode: z.enum(['while', 'for_each']),
    itemsExpr: BindingExprSchema.optional(),
    continueCondition: z
      .object({
        kind: z.literal('expr'),
        lang: z.literal('feel'),
        expression: z.string().min(1).max(1024),
      })
      .optional(),
    maxIterations: z.number().int().min(1).max(50),
    bodyEntryNodeId: z.string().min(1),
  }),
});

export const HumanNodeSchema = BaseNodeSchema.extend({
  type: z.literal('human'),
  config: z.object({
    interactionType: z.enum(['approve', 'form_input', 'select_action', 'review_artifact']),
    promptTemplate: BindingExprSchema.optional(),
    formSchema: z.array(VariableSchema).default([]),
    contextBindings: z.record(BindingExprSchema).default({}),
    timeoutSeconds: z.number().int().min(10).max(2_592_000).default(86_400),
    timeoutAction: z.enum(['escalate', 'reject', 'auto_continue']).default('escalate'),
  }),
});

export const SubflowNodeSchema = BaseNodeSchema.extend({
  type: z.literal('subflow'),
  config: z.object({
    targetWorkflowId: z.string().min(1),
    targetVersionId: z.string().min(1).optional(),
    inputBindings: z.record(BindingExprSchema).default({}),
    propagateHumanPause: z.boolean().default(true),
  }),
});

export const EndNodeSchema = BaseNodeSchema.extend({
  type: z.literal('end'),
  config: z.object({
    outputs: z
      .array(
        z.object({
          key: z.string().min(1),
          value: BindingExprSchema,
        }),
      )
      .default([]),
    deliverArtifacts: z.array(BindingExprSchema).default([]),
    summaryTemplate: BindingExprSchema.optional(),
  }),
});

export const WorkflowNodeSchema = z.discriminatedUnion('type', [
  StartNodeSchema,
  AgentNodeSchema,
  SupervisorNodeSchema,
  ConditionNodeSchema,
  ParallelNodeSchema,
  LoopNodeSchema,
  HumanNodeSchema,
  SubflowNodeSchema,
  EndNodeSchema,
]);
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourcePort: z.string().optional(),
  targetPort: z.string().optional(),
  label: z.string().optional(),
  isRework: z.boolean().optional(),
  maxReworkCount: z.number().int().min(1).max(20).optional(),
});
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;

export const NodeLayoutSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  collapsed: z.boolean().optional(),
});
export type NodeLayout = z.infer<typeof NodeLayoutSchema>;

export const WorkflowDSLSchema = z.object({
  schemaVersion: z.literal('1.0'),
  workflowId: z.string().min(1),
  meta: z.object({
    name: z.string().min(1).max(120),
    description: z.string().max(1000).optional(),
    category: z.string().max(64).optional(),
    tags: z.array(z.string()).default([]),
  }),
  inputs: z.array(VariableSchema).default([]),
  outputs: z
    .array(
      z.object({
        key: z.string().min(1),
        type: ValueTypeSchema,
        source: BindingExprSchema,
        presentation: z
          .object({
            label: z.string().optional(),
            component: z.enum(['metric', 'text', 'table', 'file', 'summary']).optional(),
            format: z.enum(['plain', 'percent', 'currency', 'number', 'boolean']).optional(),
          })
          .optional(),
      }),
    )
    .default([]),
  flowStateSchema: z.array(VariableSchema).default([]),
  nodes: z.array(WorkflowNodeSchema).min(2),
  edges: z.array(WorkflowEdgeSchema).default([]),
  layout: z.record(NodeLayoutSchema).default({}),
  defaults: z
    .object({
      executionPolicy: ExecutionPolicySchema.optional(),
      sessionPolicy: SessionPolicySchema.optional(),
    })
    .optional(),
});
export type WorkflowDSL = z.infer<typeof WorkflowDSLSchema>;
