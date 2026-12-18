import {
  bigint,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const workflows = pgTable('workflows', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').default(''),
  category: text('category').default('通用'),
  status: text('status').notNull().default('draft'), // draft | published
  draftDsl: jsonb('draft_dsl').notNull(),
  publishedVersionId: text('published_version_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workflowVersions = pgTable('workflow_versions', {
  id: text('id').primaryKey(),
  workflowId: text('workflow_id')
    .notNull()
    .references(() => workflows.id, { onDelete: 'cascade' }),
  versionNumber: integer('version_number').notNull(),
  dslJson: jsonb('dsl_json').notNull(),
  publishedBy: text('published_by').default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workflowRuns = pgTable('workflow_runs', {
  id: text('id').primaryKey(),
  workflowId: text('workflow_id')
    .notNull()
    .references(() => workflows.id),
  workflowVersionId: text('workflow_version_id').notNull(),
  applicationId: text('application_id'),
  conversationId: text('conversation_id'),
  dbosWorkflowId: text('dbos_workflow_id'),
  status: text('status').notNull().default('pending'),
  triggerSource: text('trigger_source').notNull().default('studio'),
  inputJson: jsonb('input_json').notNull(),
  outputJson: jsonb('output_json'),
  latestSeq: integer('latest_seq').notNull().default(0),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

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

export const nodeAttempts = pgTable('node_attempts', {
  id: text('id').primaryKey(),
  nodeExecutionId: text('node_execution_id')
    .notNull()
    .references(() => nodeExecutions.id, { onDelete: 'cascade' }),
  techAttempt: integer('tech_attempt').notNull(),
  status: text('status').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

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

export const artifacts = pgTable('artifacts', {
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
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const humanTasks = pgTable('human_tasks', {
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
});

export const agentRegistry = pgTable('agent_registry', {
  agentId: text('agent_id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  source: text('source').notNull(),
  capabilities: jsonb('capabilities').notNull(),
  endpointUrl: text('endpoint_url'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const applications = pgTable('applications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon'),
  workflowId: text('workflow_id')
    .notNull()
    .references(() => workflows.id),
  publishedVersionId: text('published_version_id'),
  status: text('status').notNull().default('published'),
  ownerId: text('owner_id').notNull().default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const conversations = pgTable('conversations', {
  id: text('id').primaryKey(),
  applicationId: text('application_id')
    .notNull()
    .references(() => applications.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  createdBy: text('created_by').notNull().default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  role: text('role').notNull(),
  content: text('content').notNull(),
  runId: text('run_id'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull().default(''),
  role: text('role').notNull().default('end_user'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const attachments = pgTable('attachments', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  messageId: text('message_id'),
  name: text('name').notNull(),
  mimeType: text('mime_type').notNull().default('text/plain'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  contentText: text('content_text').notNull().default(''),
  uploadedBy: text('uploaded_by').notNull().default('system'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
