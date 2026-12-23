import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { PlaygroundSessionDto, SandboxSkillDto } from '@studio/agent-protocol';

export const workflows = pgTable(
  'workflows',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').default(''),
    category: text('category').default('通用'),
    status: text('status').notNull().default('draft'), // draft | published
    draftDsl: jsonb('draft_dsl').notNull(),
    publishedVersionId: text('published_version_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('workflows_status_updated_idx').on(t.status, t.updatedAt)],
);

export const workflowVersions = pgTable(
  'workflow_versions',
  {
    id: text('id').primaryKey(),
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    dslJson: jsonb('dsl_json').notNull(),
    publishedBy: text('published_by').default('system'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('wf_versions_wf_ver_idx').on(t.workflowId, t.versionNumber)],
);

export const workflowRuns = pgTable(
  'workflow_runs',
  {
    id: text('id').primaryKey(),
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflows.id),
    workflowVersionId: text('workflow_version_id').notNull(),
    applicationId: text('application_id'),
    conversationId: text('conversation_id'),
    triggeredByMessageId: text('triggered_by_message_id'),
    idempotencyKey: text('idempotency_key'),
    dbosWorkflowId: text('dbos_workflow_id'),
    status: text('status').notNull().default('pending'),
    triggerSource: text('trigger_source').notNull().default('studio'),
    inputJson: jsonb('input_json').notNull(),
    outputJson: jsonb('output_json'),
    latestSeq: integer('latest_seq').notNull().default(0),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    index('wf_runs_started_at_idx').on(t.startedAt),
    index('wf_runs_wf_started_idx').on(t.workflowId, t.startedAt),
    index('wf_runs_source_status_started_idx').on(t.triggerSource, t.status, t.startedAt),
    index('wf_runs_conversation_started_idx').on(t.conversationId, t.startedAt),
  ],
);

export const nodeExecutions = pgTable(
  'node_executions',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    attempt: integer('attempt').notNull(),
    status: text('status').notNull(),
    sessionCode: text('session_code'),
    inputJson: jsonb('input_json'),
    outputJson: jsonb('output_json'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('node_exec_run_node_attempt_idx').on(t.runId, t.nodeId, t.attempt)],
);

export const nodeAttempts = pgTable(
  'node_attempts',
  {
    id: text('id').primaryKey(),
    nodeExecutionId: text('node_execution_id')
      .notNull()
      .references(() => nodeExecutions.id, { onDelete: 'cascade' }),
    techAttempt: integer('tech_attempt').notNull(),
    status: text('status').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('node_attempts_exec_idx').on(t.nodeExecutionId)],
);

export const executionEvents = pgTable(
  'execution_events',
  {
    eventId: text('event_id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    timestamp: text('timestamp').notNull(),
    nodeId: text('node_id'),
    attempt: integer('attempt'),
    branchKey: text('branch_key'),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
  },
  (t) => [uniqueIndex('exec_events_run_seq_idx').on(t.runId, t.seq)],
);

export const executionSnapshots = pgTable('execution_snapshots', {
  runId: text('run_id')
    .primaryKey()
    .references(() => workflowRuns.id, { onDelete: 'cascade' }),
  snapshotSeq: integer('snapshot_seq').notNull().default(0),
  snapshotJson: jsonb('snapshot_json').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sessionBindings = pgTable(
  'session_bindings',
  {
    id: text('id').primaryKey(),
    scopeKey: text('scope_key').notNull(),
    agentId: text('agent_id').notNull(),
    sessionCode: text('session_code').notNull(),
    lockedByRunId: text('locked_by_run_id'),
    lockExpiresAt: timestamp('lock_expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('session_scope_agent_idx').on(t.scopeKey, t.agentId)],
);

export const sdkSessionItems = pgTable(
  'sdk_session_items',
  {
    id: text('id').primaryKey(),
    sessionCode: text('session_code').notNull(),
    seq: integer('seq').notNull(),
    itemJson: jsonb('item_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('sdk_session_items_code_seq_idx').on(t.sessionCode, t.seq)],
);

export const sandboxSessionStates = pgTable('sandbox_session_states', {
  sessionCode: text('session_code').primaryKey(),
  agentId: text('agent_id').notNull(),
  backendId: text('backend_id').notNull(),
  serializedStateJson: jsonb('serialized_state_json').$type<Record<string, unknown>>().notNull(),
  snapshotId: text('snapshot_id'),
  runStateJson: jsonb('run_state_json').$type<Record<string, unknown> | null>(),
  status: text('status').notNull().default('active'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    attempt: integer('attempt').notNull(),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    version: integer('version').notNull().default(1),
    contentText: text('content_text').notNull(),
    sha256: text('sha256'),
    storagePath: text('storage_path'),
    sourceAgentId: text('source_agent_id'),
    parentArtifactIdsJson: jsonb('parent_artifact_ids_json').$type<string[] | null>(),
    allowedAgentIdsJson: jsonb('allowed_agent_ids_json').$type<string[] | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('artifacts_run_created_idx').on(t.runId, t.createdAt)],
);

export const humanTasks = pgTable(
  'human_tasks',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    nodeLabel: text('node_label').notNull(),
    attempt: integer('attempt').notNull(),
    resumeTopic: text('resume_topic').notNull(),
    status: text('status').notNull().default('pending'), // pending | resolved | expired
    prompt: text('prompt').notNull(),
    formSchema: jsonb('form_schema').notNull(),
    contextJson: jsonb('context_json').notNull(),
    responseJson: jsonb('response_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('human_tasks_status_created_idx').on(t.status, t.createdAt),
    index('human_tasks_run_created_idx').on(t.runId, t.createdAt),
  ],
);

export const agentRegistry = pgTable('agent_registry', {
  agentId: text('agent_id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  source: text('source').notNull(),
  provider: text('provider'), // 'native' | 'workbench' | 'a2a'
  modelId: text('model_id'),
  systemPrompt: text('system_prompt'),
  sandboxConfigJson: jsonb('sandbox_config_json').$type<Record<string, unknown> | null>(),
  skillsJson: jsonb('skills_json').$type<string[] | null>(),
  status: text('status').default('published'),
  version: integer('version').default(1),
  capabilities: jsonb('capabilities').notNull(),
  endpointUrl: text('endpoint_url'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const conversationWakeups = pgTable('conversation_wakeups', {
  wakeupKey: text('wakeup_key').primaryKey(),
  conversationId: text('conversation_id').notNull(),
  runId: text('run_id').notNull(),
  eventType: text('event_type').notNull(),
  status: text('status').notNull().default('processing'), // processing | completed | failed
  messageId: text('message_id'),
  attempts: integer('attempts').notNull().default(1),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const applications = pgTable(
  'applications',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    icon: text('icon'),
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflows.id),
    publishedVersionId: text('published_version_id'),
    mainAgentId: text('main_agent_id'),
    mainAgentPrompt: text('main_agent_prompt'),
    configJson: jsonb('config_json'),
    status: text('status').notNull().default('published'),
    ownerId: text('owner_id').notNull().default('system'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('applications_status_updated_idx').on(t.status, t.updatedAt),
    index('applications_workflow_idx').on(t.workflowId),
  ],
);

export const applicationCapabilities = pgTable(
  'application_capabilities',
  {
    id: text('id').primaryKey(),
    applicationId: text('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    capabilityType: text('capability_type').notNull().default('workflow'), // workflow | connector | skill
    targetId: text('target_id').notNull(),
    toolAlias: text('tool_alias'),
    toolDescription: text('tool_description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('app_cap_unique_idx').on(t.applicationId, t.capabilityType, t.targetId),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    applicationId: text('application_id')
      .notNull()
      .references(() => applications.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    pinned: boolean('pinned').notNull().default(false),
    mainAgentSessionCode: text('main_agent_session_code'),
    createdBy: text('created_by').notNull().default('system'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('conversations_app_updated_idx').on(t.applicationId, t.updatedAt)],
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    runId: text('run_id'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('messages_conv_created_idx').on(t.conversationId, t.createdAt)],
);

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull().default(''),
  role: text('role').notNull().default('end_user'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const attachments = pgTable(
  'attachments',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    messageId: text('message_id'),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull().default('text/plain'),
    sizeBytes: integer('size_bytes').notNull().default(0),
    contentText: text('content_text').notNull().default(''),
    contentBase64: text('content_base64'),
    parseStatus: text('parse_status').notNull().default('pending'),
    parsedCacheJson: jsonb('parsed_cache_json').$type<Record<string, unknown> | null>(),
    uploadedBy: text('uploaded_by').notNull().default('system'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('attachments_conv_created_idx').on(t.conversationId, t.createdAt)],
);

export const avatarAssets = pgTable('avatar_assets', {
  id: text('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const modelProviders = pgTable('model_providers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  protocol: text('protocol').notNull().default('openai-compatible'),
  baseUrl: text('base_url').notNull(),
  logo: text('logo').notNull().default(''),
  apiKeyEnvRef: text('api_key_env_ref').notNull().default(''),
  apiKeyEncrypted: text('api_key_encrypted'),
  enabled: boolean('enabled').notNull().default(true),
  status: text('status').notNull().default('untested'),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  lastError: text('last_error'),
  assetKind: text('asset_kind').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const modelDefinitions = pgTable('model_definitions', {
  id: text('id').primaryKey(),
  providerId: text('provider_id')
    .notNull()
    .references(() => modelProviders.id, { onDelete: 'cascade' }),
  modelId: text('model_id').notNull(),
  name: text('name').notNull(),
  brand: text('brand').notNull().default('custom'),
  contextWindow: integer('context_window').notNull().default(65536),
  capabilitiesJson: jsonb('capabilities_json')
    .$type<{ vision: boolean; tools: boolean; reasoning: boolean; structuredOutput: boolean }>()
    .notNull(),
  defaultParamsJson: jsonb('default_params_json').$type<Record<string, unknown> | null>(),
  enabled: boolean('enabled').notNull().default(true),
  isDefault: boolean('is_default').notNull().default(false),
  source: text('source').notNull().default('sandbox'),
  discovered: boolean('discovered').notNull().default(false),
  assetKind: text('asset_kind').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/** 模型供应商配置变更审计（仅记录操作者、动作与目标主机，不记录任何密钥或完整查询串） */
export const modelProviderAuditLogs = pgTable('model_provider_audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').notNull().default('system'),
  actorRole: text('actor_role').notNull().default('system'),
  action: text('action').notNull(),
  providerId: text('provider_id'),
  baseUrlHost: text('base_url_host'),
  detailJson: jsonb('detail_json').$type<Record<string, unknown> | null>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sandboxSkills = pgTable('sandbox_skills', {
  id: text('id').primaryKey(),
  dataJson: jsonb('data_json').$type<SandboxSkillDto>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sandboxPlaygroundSessions = pgTable('sandbox_playground_sessions', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),
  dataJson: jsonb('data_json').$type<PlaygroundSessionDto>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sandboxConnectors = pgTable('sandbox_connectors', {
  id: text('id').primaryKey(),
  dataJson: jsonb('data_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
