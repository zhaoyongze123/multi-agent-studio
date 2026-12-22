import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, asc, desc, eq, exists, inArray, sql } from 'drizzle-orm';
import {
  ContextReferenceSchema,
  CreateConversationRequestSchema,
  fitContextReferencesToBudget,
  MAX_REFERENCE_EXCERPT_CHARS,
  MAX_SUGGESTED_FOLLOWUPS,
  MessageFeedbackRequestSchema,
  MessageIntentSchema,
  resolveMessageIntentPolicy,
  sanitizeSuggestedFollowups,
  SendMessageRequestSchema,
  UpdateConversationRequestSchema,
  UploadAttachmentRequestSchema,
  type AttachmentRefDto,
  type ContextReference,
  type ConversationCitationPartDto,
  type ConversationDto,
  type ConversationMessagePartDto,
  type ConversationStreamEvent,
  type MessageDto,
  type MessageIntent,
  type SuggestedFollowup,
  type RunSnapshot,
} from '@studio/contracts';
import {
  buildStandardWorkflowLifecycleTools,
  type ConversationToolDefinition,
  type MainAgentAdapter,
  type MainAgentAttachmentContext,
  type MainAgentToolExecutor,
  type MainAgentTurnResult,
} from '@studio/agent-protocol';
import { resolveAgentProviderMode } from '../adapters/provider-config.js';
import { AgentInvocationCancelledError } from '../adapters/a2a-agent.adapter.js';
import { WorkbenchMainAgentAdapter } from '../adapters/workbench-main-agent.adapter.js';
import { NativeMainAgentAdapter } from '../runtime/agent/native/index.js';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import {
  artifacts,
  attachments,
  conversationWakeups,
  conversations,
  executionSnapshots,
  messages,
  workflowRuns,
  workflows,
} from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
import type { ConversationWakeupPayload } from '../runtime/runtime-bridge.js';
import { ApplicationsService } from './applications.service.js';
import { AttachmentService } from './attachment.service.js';
import { buildRunCitations } from './conversation-citations.js';
import { buildSuggestedFollowups } from './conversation-followups.js';
import { DocumentParserService } from './document-parser.service.js';
import { ModelsService } from './models.service.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';
import { WorkflowToolAdapter } from './workflow-tool.adapter.js';

function toConversationDto(row: typeof conversations.$inferSelect): ConversationDto {
  return {
    id: row.id,
    applicationId: row.applicationId,
    title: row.title,
    pinned: Boolean(row.pinned),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

interface AttachmentPreviewRow {
  id: string;
  conversationId: string;
  messageId: string | null;
  name: string;
  mimeType: string;
  sizeBytes: number;
  previewText: string;
  createdAt: Date;
}

// 会话附件读取工具：主 Agent 自主决定是否读取解析后的附件内容，支持大文档分页读取
const READ_ATTACHMENT_TOOL: ConversationToolDefinition = {
  name: 'read_attachment',
  description:
    '读取当前会话中用户上传附件的解析文本、表格及页码信息（支持 PDF、Word、Excel、CSV、Markdown、TXT、JSON），支持大文档分页读取。',
  kind: 'attachment_read',
  parametersSchema: {
    type: 'object',
    properties: {
      attachmentId: { type: 'string', description: '附件 ID（如 att_xxxx）' },
      pageRange: {
        type: 'object',
        description: '可选分页范围（从 1 开始），用于大文档按页分段读取',
        properties: {
          start: { type: 'number', description: '起始页码（从 1 开始）' },
          end: { type: 'number', description: '结束页码（含）' },
        },
      },
    },
    required: ['attachmentId'],
  },
};

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENT_MB = MAX_ATTACHMENT_BYTES / (1024 * 1024);
const MAIN_AGENT_FAILURE_MESSAGE = '消息处理失败，请稍后重试';
// SVG / HTML / JS 等主动内容可在浏览器内执行脚本，禁止上传
const BLOCKED_ACTIVE_CONTENT_MIME_TYPES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
]);

const ATTACHMENT_PREVIEW_SELECT = {
  id: attachments.id,
  conversationId: attachments.conversationId,
  messageId: attachments.messageId,
  name: attachments.name,
  mimeType: attachments.mimeType,
  sizeBytes: attachments.sizeBytes,
  previewText: sql<string>`left(${attachments.contentText}, 600)`,
  createdAt: attachments.createdAt,
};

type ToolExecutionPolicy = 'full' | 'read_only';

// 只读意图下仅允许查询类标准工具；写工具（启动/取消工作流、提交人工审批）在执行器层直接拦截
const READ_ONLY_STANDARD_TOOL_NAMES = new Set(
  buildStandardWorkflowLifecycleTools()
    .filter((tool) => tool.kind === 'workflow_read')
    .map((tool) => tool.name),
);

const READ_ONLY_BLOCKED_RESULT = {
  error: 'readonly_intent_blocked',
  message: '当前为只读分析操作，已阻止会改变业务状态或启动工作流的工具调用。',
};

/** 由 clientRequestId 派生确定性消息 ID，配合主键唯一约束保证并发重复提交只落一条消息 */
function deriveIdempotentMessageId(
  conversationId: string,
  clientRequestId: string,
  role: 'user' | 'assistant',
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${conversationId}:${role}:${clientRequestId}`)
    .digest('hex')
    .slice(0, 16);
  return `msg_${digest}`;
}

/** 去除 Markdown 标记与空白，用于校验从渲染文本中划选的引用摘录确实源自原消息 */
function normalizeQuoteMatchText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[a-zA-Z0-9_-]*\n?/g, '')
    .replace(/[`*_~#>|\\]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/** 引用摘录可匹配消息正文或可见文本 parts（兼容 Markdown 渲染后划选与流式文本） */
function messageMatchesQuoteExcerpt(
  row: typeof messages.$inferSelect,
  excerpt: string,
): boolean {
  const candidates = [row.content ?? ''];
  const meta = row.metadata as Record<string, unknown> | null;
  if (Array.isArray(meta?.parts)) {
    for (const part of meta.parts) {
      if (!part || typeof part !== 'object') continue;
      const textPart = part as { kind?: unknown; text?: unknown };
      if (textPart.kind === 'text' && typeof textPart.text === 'string') {
        candidates.push(textPart.text);
      }
    }
  }
  if (candidates.some((candidate) => candidate.includes(excerpt))) return true;
  const normalizedExcerpt = normalizeQuoteMatchText(excerpt);
  if (!normalizedExcerpt) return false;
  return candidates.some((candidate) =>
    normalizeQuoteMatchText(candidate).includes(normalizedExcerpt),
  );
}

function toAttachmentPreviewDto(row: AttachmentPreviewRow): AttachmentRefDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    messageId: row.messageId ?? null,
    name: row.name,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    previewText: row.previewText,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAttachmentDto(row: typeof attachments.$inferSelect): AttachmentRefDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    messageId: row.messageId ?? null,
    name: row.name,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    previewText: row.contentText.slice(0, 600),
    createdAt: row.createdAt.toISOString(),
  };
}

function toMessageDto(
  row: typeof messages.$inferSelect,
  msgAttachments: AttachmentRefDto[] = [],
): MessageDto {
  const meta = (row.metadata as Record<string, unknown> | null) ?? null;
  const parsedReferences: ContextReference[] = [];
  if (Array.isArray(meta?.references)) {
    for (const raw of meta.references) {
      const parsedRef = ContextReferenceSchema.safeParse(raw);
      if (parsedRef.success) parsedReferences.push(parsedRef.data);
    }
  }
  const parsedIntent = MessageIntentSchema.safeParse(meta?.intent);
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as MessageDto['role'],
    content: row.content,
    runId: row.runId ?? null,
    metadata: meta,
    attachments: msgAttachments,
    references: parsedReferences,
    intent: parsedIntent.success ? parsedIntent.data : 'ask',
    suggestedFollowups: sanitizeSuggestedFollowups(meta?.suggestedFollowups),
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * 按真实事件顺序追加文本增量：仅在末尾 part 仍是文本时合并；
 * 一旦发生工具调用（末尾变为 tool_call），后续文本会新起一个 text part，
 * 保证「工具调用前文本 → 工具调用 → 工具调用后正文」的展示顺序与真实执行顺序一致。
 */
export function appendTextDeltaToParts(
  parts: ConversationMessagePartDto[],
  assistantMsgId: string,
  delta: string,
): Extract<ConversationMessagePartDto, { kind: 'text' }> {
  const last = parts[parts.length - 1];
  if (last && last.kind === 'text') {
    last.text += delta;
    return last;
  }
  const next: Extract<ConversationMessagePartDto, { kind: 'text' }> = {
    kind: 'text',
    id: `part_text_${assistantMsgId}_${parts.length}`,
    text: delta,
  };
  parts.push(next);
  return next;
}

@Injectable()
export class ConversationsService {
  private readonly streamListeners = new Map<
    string,
    Set<(event: ConversationStreamEvent) => void>
  >();
  private readonly activeTurns = new Map<string, AbortController>();
  private readonly pendingWakeupKeys = new Set<string>();

  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly applicationsService: ApplicationsService,
    private readonly runsService: RunsService,
    private readonly workflowToolAdapter: WorkflowToolAdapter,
    private readonly eventStore: EventStoreService,
    private readonly workbenchMainAgentAdapter: WorkbenchMainAgentAdapter,
    private readonly nativeMainAgentAdapter: NativeMainAgentAdapter,
    @Optional() private readonly documentParser: DocumentParserService = new DocumentParserService(),
    @Optional() private readonly modelsService: ModelsService = new ModelsService(),
    @Optional() private readonly attachmentService?: AttachmentService,
  ) {
    if (!this.attachmentService) {
      this.attachmentService = new AttachmentService(this.db, this.documentParser);
    }
  }

  private resolveMainAgentAdapter(): MainAgentAdapter {
    if (resolveAgentProviderMode() === 'workbench') {
      return this.workbenchMainAgentAdapter;
    }
    return this.nativeMainAgentAdapter;
  }

  /** 将主 Agent 在隔离工作区 outputs/ 真实生成的交付文件登记为助手消息附件 */
  private async persistAssistantOutputs(
    conversationId: string,
    messageId: string,
    outputs: NonNullable<MainAgentTurnResult['outputs']>,
  ): Promise<AttachmentRefDto[]> {
    const persisted: AttachmentRefDto[] = [];
    for (const output of outputs) {
      const id = `att_${crypto.randomUUID().slice(0, 12)}`;
      const contentBase64 = output.contentBase64 ?? null;
      const contentText = output.contentText ?? '';
      const sizeBytes =
        output.sizeBytes > 0
          ? output.sizeBytes
          : contentBase64
            ? Buffer.from(contentBase64, 'base64').byteLength
            : Buffer.byteLength(contentText, 'utf8');
      const [inserted] = await this.db
        .insert(attachments)
        .values({
          id,
          conversationId,
          messageId,
          name: output.name,
          mimeType: output.mimeType || 'application/octet-stream',
          sizeBytes,
          contentText,
          contentBase64,
          parseStatus: 'pending',
          uploadedBy: 'assistant',
        })
        .returning();
      if (inserted) persisted.push(toAttachmentDto(inserted));
    }
    return persisted;
  }

  private buildSystemInstruction(app: {
    name: string;
    description: string;
    mainAgentPrompt?: string | null;
  }): string {
    return [
      `你是「${app.name}」的主对话智能体（Main Agent），负责与企业用户自然对话、理解意图、按需异步调度已发布的工作流能力并解释结果。`,
      app.description ? `应用职责：${app.description}` : '',
      app.mainAgentPrompt?.trim() ? `\n【应用级主 Agent 角色指令】\n${app.mainAgentPrompt.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  subscribeConversationEvents(
    conversationId: string,
    listener: (event: ConversationStreamEvent) => void,
  ): () => void {
    let set = this.streamListeners.get(conversationId);
    if (!set) {
      set = new Set();
      this.streamListeners.set(conversationId, set);
    }
    set.add(listener);
    return () => {
      const current = this.streamListeners.get(conversationId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.streamListeners.delete(conversationId);
      }
    };
  }

  private emitConversationEvent(conversationId: string, event: ConversationStreamEvent): void {
    const listeners = this.streamListeners.get(conversationId);
    if (!listeners || listeners.size === 0) return;
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // Ignore individual listener errors so other subscribers continue receiving events
      }
    }
  }

  async assertConversationExists(conversationId: string): Promise<void> {
    const [conv] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
  }

  /**
   * 会话级访问权限：终端用户仅可访问自己创建的会话；设计者/管理员保持全局访问。
   */
  async assertConversationAccess(conversationId: string, actor?: RequestActor): Promise<void> {
    const [conv] = await this.db
      .select({ id: conversations.id, createdBy: conversations.createdBy })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
    if (!actor || actor.role !== 'end_user') return;
    if (conv.createdBy !== actor.userId) {
      throw new ForbiddenException('无权访问其他用户的会话');
    }
  }

  async cancelTurn(conversationId: string): Promise<{ ok: boolean; cancelled: boolean }> {
    await this.assertConversationExists(conversationId);
    const controller = this.activeTurns.get(conversationId);
    if (controller) {
      controller.abort();
      this.activeTurns.delete(conversationId);
      return { ok: true, cancelled: true };
    }
    // 清理异常遗留或进程重启后的孤儿 streaming 消息，避免前端永久卡在「正在思考」
    const orphaned = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.role, 'assistant'),
          sql`${messages.metadata}->>'status' = 'streaming'`,
        ),
      );
    if (orphaned.length === 0) {
      return { ok: true, cancelled: false };
    }
    for (const row of orphaned) {
      const meta = (row.metadata as Record<string, unknown> | null) ?? {};
      const nextText = row.content.trim() || '已停止生成。';
      const rawParts = Array.isArray(meta.parts)
        ? [...(meta.parts as ConversationMessagePartDto[])]
        : [];
      if (rawParts[0] && rawParts[0].kind === 'text') {
        rawParts[0] = { ...rawParts[0], text: nextText };
      } else if (rawParts.length === 0) {
        rawParts.push({ kind: 'text', id: `part_reply_${row.id}`, text: nextText });
      }
      const [updated] = await this.db
        .update(messages)
        .set({
          content: nextText,
          metadata: {
            ...meta,
            status: 'completed',
            cancelled: true,
            parts: rawParts,
          },
        })
        .where(eq(messages.id, row.id))
        .returning();
      if (updated) {
        this.emitConversationEvent(conversationId, {
          type: 'message.completed',
          conversationId,
          message: toMessageDto(updated),
        });
      }
    }
    return { ok: true, cancelled: true };
  }

  private createToolExecutor(
    applicationId: string,
    conversationId: string,
    capabilities: Awaited<ReturnType<WorkflowToolAdapter['resolveApplicationCapabilities']>>,
    actor?: RequestActor,
    attachmentContexts?: MainAgentAttachmentContext[],
    policy: ToolExecutionPolicy = 'full',
  ): {
    executor: MainAgentToolExecutor;
    getStartedRun: () => {
      runId: string;
      workflowId: string;
      workflowVersionId: string;
      workflowName: string;
      callId: string;
      toolName: string;
    } | null;
  } {
    let startedRun: {
      runId: string;
      workflowId: string;
      workflowVersionId: string;
      workflowName: string;
      callId: string;
      toolName: string;
    } | null = null;

    const executor: MainAgentToolExecutor = {
      execute: async (callId, toolName, args) => {
        if (toolName === 'read_attachment') {
          const attachmentId = typeof args.attachmentId === 'string' ? args.attachmentId : '';
          if (!attachmentId) return { result: { error: 'attachmentId is required' } };
          const rawPageRange =
            args.pageRange && typeof args.pageRange === 'object'
              ? (args.pageRange as { start?: unknown; end?: unknown })
              : undefined;
          const pageRange = rawPageRange
            ? {
                ...(typeof rawPageRange.start === 'number' ? { start: rawPageRange.start } : {}),
                ...(typeof rawPageRange.end === 'number' ? { end: rawPageRange.end } : {}),
              }
            : undefined;
          const parsed = await this.attachmentService!.parseOrGetCached({
            attachmentId,
            conversationId,
            pageRange,
          });
          if ('error' in parsed) {
            return { result: { error: parsed.error } };
          }
          if (parsed.modality === 'image') {
            return {
              result: {
                attachmentId: parsed.attachmentId,
                filename: parsed.filename,
                mimeType: parsed.mimeType,
                sizeBytes: parsed.sizeBytes,
                parseStatus: parsed.parseStatus,
                modality: 'image',
                cached: parsed.cached,
                note: '图片内容由多模态视觉模型直接理解；若当前所选模型不支持视觉，请切换至支持视觉的模型或提供文字描述。',
              },
            };
          }
          return {
            result: {
              attachmentId: parsed.attachmentId,
              filename: parsed.filename,
              mimeType: parsed.mimeType,
              sizeBytes: parsed.sizeBytes,
              parseStatus: parsed.parseStatus,
              ...(parsed.pageCount !== undefined ? { pageCount: parsed.pageCount } : {}),
              content: parsed.content,
              tables: parsed.tables,
              warnings: parsed.warnings,
              cached: parsed.cached,
              parserVersion: parsed.parserVersion,
            },
          };
        }

        const cap = capabilities.find((c) => c.toolName === toolName);
        if (cap) {
          if (policy === 'read_only') {
            return { result: { ...READ_ONLY_BLOCKED_RESULT, toolName } };
          }
          // 附件以资源引用形式随工作流启动，不把完整 Base64 塞进模型上下文
          const workflowArgs =
            attachmentContexts && attachmentContexts.length > 0 && args.attachments === undefined
              ? {
                  ...args,
                  attachments: attachmentContexts.map((a) => ({
                    id: a.id,
                    name: a.name,
                    mimeType: a.mimeType,
                    sizeBytes: a.sizeBytes,
                  })),
                }
              : args;
          const out = await this.workflowToolAdapter.executeStartWorkflow({
            applicationId,
            conversationId,
            capability: cap,
            args: workflowArgs,
            actor,
          });
          if (out.runId) {
            startedRun = {
              runId: out.runId,
              workflowId: cap.workflowId,
              workflowVersionId: cap.versionId,
              workflowName: cap.workflowName,
              callId,
              toolName,
            };
          }
          return out;
        }

        // 只读策略下仅放行查询类标准工具，写操作（取消流程、提交审批等）一律拦截
        if (policy === 'read_only' && !READ_ONLY_STANDARD_TOOL_NAMES.has(toolName)) {
          return { result: { ...READ_ONLY_BLOCKED_RESULT, toolName } };
        }

        const lifecycleResult = await this.workflowToolAdapter.executeStandardLifecycleTool(
          toolName,
          args,
          actor,
        );
        if (lifecycleResult) {
          return lifecycleResult;
        }

        return { result: { error: `Unknown tool: ${toolName}` } };
      },
    };

    return { executor, getStartedRun: () => startedRun };
  }

  async listByApplication(
    applicationId: string,
    actor?: RequestActor,
  ): Promise<ConversationDto[]> {
    await this.applicationsService.getById(applicationId);
    const hasFormalMessages = exists(
      this.db
        .select({ one: sql`1` })
        .from(messages)
        .where(eq(messages.conversationId, conversations.id)),
    );
    const whereClause =
      actor?.role === 'end_user'
        ? and(
            eq(conversations.applicationId, applicationId),
            eq(conversations.createdBy, actor.userId),
            hasFormalMessages,
          )
        : and(eq(conversations.applicationId, applicationId), hasFormalMessages);
    const rows = await this.db
      .select()
      .from(conversations)
      .where(whereClause)
      .orderBy(desc(conversations.pinned), desc(conversations.updatedAt));
    return rows.map(toConversationDto);
  }

  async create(
    applicationId: string,
    rawBody: unknown,
    createdBy = 'user',
  ): Promise<ConversationDto> {
    await this.applicationsService.getById(applicationId);
    const parsed = CreateConversationRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const id = `conv_${crypto.randomUUID().slice(0, 12)}`;
    const title = parsed.data.title ?? '新对话';
    const [inserted] = await this.db
      .insert(conversations)
      .values({
        id,
        applicationId,
        title,
        pinned: false,
        createdBy,
      })
      .returning();

    return toConversationDto(inserted!);
  }

  async renameConversation(
    conversationId: string,
    rawBody: unknown,
  ): Promise<ConversationDto> {
    const parsed = UpdateConversationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException('会话更新参数无效');
    }

    const patch: { title?: string; pinned?: boolean; updatedAt: Date } = {
      updatedAt: new Date(),
    };
    if (parsed.data.title !== undefined) {
      const trimmed = parsed.data.title.trim();
      if (!trimmed) throw new BadRequestException('会话名称不能为空');
      patch.title = trimmed;
    }
    if (parsed.data.pinned !== undefined) {
      patch.pinned = parsed.data.pinned;
    }

    const [updated] = await this.db
      .update(conversations)
      .set(patch)
      .where(eq(conversations.id, conversationId))
      .returning();
    if (!updated) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
    return toConversationDto(updated);
  }

  async setMessageFeedback(
    conversationId: string,
    messageId: string,
    rawBody: unknown,
  ): Promise<MessageDto> {
    const parsed = MessageFeedbackRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const [existing] = await this.db
      .select()
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
      .limit(1);
    if (!existing) {
      throw new NotFoundException(`Message ${messageId} not found`);
    }
    const nextMeta: Record<string, unknown> = {
      ...((existing.metadata as Record<string, unknown> | null) ?? {}),
    };
    if (parsed.data.rating === null) {
      delete nextMeta.feedback;
    } else {
      nextMeta.feedback = {
        rating: parsed.data.rating,
        ...(parsed.data.comment ? { comment: parsed.data.comment } : {}),
        updatedAt: new Date().toISOString(),
      };
    }
    const [updated] = await this.db
      .update(messages)
      .set({ metadata: nextMeta })
      .where(eq(messages.id, messageId))
      .returning();
    const updatedDto = toMessageDto(updated!);
    this.emitConversationEvent(conversationId, {
      type: 'message.updated',
      conversationId,
      message: updatedDto,
    });
    return updatedDto;
  }

  async deleteConversation(conversationId: string): Promise<{ ok: boolean; deletedId: string }> {
    const [deleted] = await this.db
      .delete(conversations)
      .where(eq(conversations.id, conversationId))
      .returning({ id: conversations.id });
    if (!deleted) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
    return { ok: true, deletedId: deleted.id };
  }

  async uploadAttachment(
    conversationId: string,
    rawBody: unknown,
    uploadedBy = 'user',
  ): Promise<AttachmentRefDto> {
    const [conv] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const parsed = UploadAttachmentRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const normalizedMime = parsed.data.mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
    if (BLOCKED_ACTIVE_CONTENT_MIME_TYPES.has(normalizedMime)) {
      throw new BadRequestException(
        '不允许上传可执行或主动内容类型的附件（如 SVG / HTML / JavaScript）',
      );
    }

    const id = `att_${crypto.randomUUID().slice(0, 12)}`;
    const contentBase64 = parsed.data.contentBase64?.trim() || null;
    const sizeBytes = contentBase64
      ? Buffer.from(contentBase64, 'base64').byteLength
      : Buffer.byteLength(parsed.data.contentText, 'utf8');
    if (sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException(`附件超过 ${MAX_ATTACHMENT_MB}MB 上限，请压缩后重试`);
    }
    const [inserted] = await this.db
      .insert(attachments)
      .values({
        id,
        conversationId,
        messageId: null,
        name: parsed.data.name,
        mimeType: normalizedMime || 'application/octet-stream',
        sizeBytes,
        contentText: parsed.data.contentText,
        contentBase64,
        uploadedBy,
      })
      .returning();

    return toAttachmentDto(inserted!);
  }

  async listAttachments(conversationId: string): Promise<AttachmentRefDto[]> {
    const [conv] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const rows = await this.db
      .select(ATTACHMENT_PREVIEW_SELECT)
      .from(attachments)
      .where(eq(attachments.conversationId, conversationId))
      .orderBy(desc(attachments.createdAt));

    return rows.map(toAttachmentPreviewDto);
  }

  async getAttachment(conversationId: string, attachmentId: string) {
    const [row] = await this.db
      .select()
      .from(attachments)
      .where(
        and(
          eq(attachments.id, attachmentId),
          eq(attachments.conversationId, conversationId),
        ),
      )
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Attachment ${attachmentId} not found`);
    }

    return {
      ...toAttachmentDto(row),
      contentText: row.contentText,
    };
  }

  async getAttachmentBinary(
    conversationId: string,
    attachmentId: string,
  ): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
    const [row] = await this.db
      .select()
      .from(attachments)
      .where(
        and(
          eq(attachments.id, attachmentId),
          eq(attachments.conversationId, conversationId),
        ),
      )
      .limit(1);
    if (!row) {
      throw new NotFoundException(`Attachment ${attachmentId} not found`);
    }
    const buffer = row.contentBase64
      ? Buffer.from(row.contentBase64, 'base64')
      : Buffer.from(row.contentText, 'utf8');
    return {
      name: row.name,
      mimeType: row.mimeType || 'application/octet-stream',
      buffer,
    };
  }

  async getWithMessages(conversationId: string): Promise<{
    conversation: ConversationDto;
    messages: MessageDto[];
    attachments: AttachmentRefDto[];
  }> {
    const [conv] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const [msgRows, attRows] = await Promise.all([
      this.db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(asc(messages.createdAt)),
      this.db
        .select(ATTACHMENT_PREVIEW_SELECT)
        .from(attachments)
        .where(eq(attachments.conversationId, conversationId))
        .orderBy(desc(attachments.createdAt)),
    ]);

    const attDtos = attRows.map(toAttachmentPreviewDto);
    const byMsg = new Map<string, AttachmentRefDto[]>();
    for (const att of attDtos) {
      if (att.messageId) {
        const list = byMsg.get(att.messageId) ?? [];
        list.push(att);
        byMsg.set(att.messageId, list);
      }
    }

    return {
      conversation: toConversationDto(conv),
      messages: msgRows.map((m) => toMessageDto(m, byMsg.get(m.id) ?? [])),
      attachments: attDtos,
    };
  }

  /**
   * 服务端引用解析：校验引用资源真实存在、归属当前会话/用户且版本有效。
   * 引用不存在、越权或版本无效时直接拒绝请求，绝不静默替换为其他内容。
   */
  private async resolveReferences(
    conversationId: string,
    references: ContextReference[],
  ): Promise<ContextReference[]> {
    if (references.length === 0) return [];
    const resolved: ContextReference[] = [];
    for (const ref of references) {
      const id = ref.id ?? `ref_${crypto.randomUUID().slice(0, 8)}`;
      if (ref.kind === 'message') {
        const [messageRow] = await this.db
          .select()
          .from(messages)
          .where(
            and(eq(messages.id, ref.sourceId), eq(messages.conversationId, conversationId)),
          )
          .limit(1);
        if (!messageRow) {
          throw new BadRequestException(`引用的消息不存在或不属于当前会话：${ref.sourceId}`);
        }
        const content = messageRow.content ?? '';
        if (
          ref.excerpt &&
          ref.excerpt.length > 0 &&
          !messageMatchesQuoteExcerpt(messageRow, ref.excerpt)
        ) {
          throw new BadRequestException('引用内容与原始消息不一致，已拒绝该引用');
        }
        const excerpt = (ref.excerpt && ref.excerpt.length > 0 ? ref.excerpt : content).slice(
          0,
          MAX_REFERENCE_EXCERPT_CHARS,
        );
        resolved.push({
          id,
          kind: 'message',
          sourceId: messageRow.id,
          label:
            ref.label?.trim() ||
            (messageRow.role === 'assistant' ? '历史回答片段' : '历史消息片段'),
          ...(excerpt ? { excerpt } : {}),
          ...(messageRow.runId ? { runId: messageRow.runId } : {}),
          ...(ref.locator ? { locator: ref.locator } : {}),
        });
        continue;
      }
      if (ref.kind === 'artifact') {
        const [artifactRow] = await this.db
          .select()
          .from(artifacts)
          .where(eq(artifacts.id, ref.sourceId))
          .limit(1);
        if (!artifactRow) {
          throw new BadRequestException(`引用的产物不存在：${ref.sourceId}`);
        }
        const [runRow] = await this.db
          .select({ id: workflowRuns.id, conversationId: workflowRuns.conversationId })
          .from(workflowRuns)
          .where(eq(workflowRuns.id, artifactRow.runId))
          .limit(1);
        if (!runRow || runRow.conversationId !== conversationId) {
          throw new BadRequestException(`引用的产物不属于当前会话：${ref.sourceId}`);
        }
        if (ref.runId && ref.runId !== artifactRow.runId) {
          throw new BadRequestException('引用的产物与执行记录不匹配');
        }
        if (ref.version !== undefined && artifactRow.version !== ref.version) {
          throw new BadRequestException(
            `引用产物版本无效：期望 v${ref.version}，当前 v${artifactRow.version}`,
          );
        }
        const excerpt = (ref.excerpt ?? artifactRow.contentText).slice(
          0,
          MAX_REFERENCE_EXCERPT_CHARS,
        );
        resolved.push({
          id,
          kind: 'artifact',
          sourceId: artifactRow.id,
          label: ref.label?.trim() || artifactRow.name,
          ...(excerpt ? { excerpt } : {}),
          runId: artifactRow.runId,
          version: artifactRow.version,
          ...(ref.locator ? { locator: ref.locator } : {}),
        });
        continue;
      }
      if (ref.kind === 'run') {
        const [runRow] = await this.db
          .select()
          .from(workflowRuns)
          .where(eq(workflowRuns.id, ref.sourceId))
          .limit(1);
        if (!runRow || runRow.conversationId !== conversationId) {
          throw new BadRequestException(
            `引用的执行记录不存在或不属于当前会话：${ref.sourceId}`,
          );
        }
        if (ref.runId && ref.runId !== runRow.id) {
          throw new BadRequestException('引用的执行记录标识不一致');
        }
        const nodeId = ref.locator?.nodeId;
        if (nodeId) {
          const [snapshotRow] = await this.db
            .select({ snapshotJson: executionSnapshots.snapshotJson })
            .from(executionSnapshots)
            .where(eq(executionSnapshots.runId, runRow.id))
            .limit(1);
          const snapshot = snapshotRow?.snapshotJson as RunSnapshot | undefined;
          const nodeExists = Boolean(
            snapshot &&
              (snapshot.nodes?.[nodeId] ||
                Object.values(snapshot.invocations ?? {}).some((inv) => inv.nodeId === nodeId)),
          );
          if (!nodeExists) {
            throw new BadRequestException(`引用的执行节点不存在：${nodeId}`);
          }
        }
        const [workflowRow] = await this.db
          .select({ name: workflows.name })
          .from(workflows)
          .where(eq(workflows.id, runRow.workflowId))
          .limit(1);
        resolved.push({
          id,
          kind: 'run',
          sourceId: runRow.id,
          label: ref.label?.trim() || workflowRow?.name || runRow.workflowId,
          ...(ref.excerpt ? { excerpt: ref.excerpt.slice(0, MAX_REFERENCE_EXCERPT_CHARS) } : {}),
          runId: runRow.id,
          ...(ref.locator ? { locator: ref.locator } : {}),
        });
        continue;
      }
      const [attachmentRow] = await this.db
        .select()
        .from(attachments)
        .where(
          and(eq(attachments.id, ref.sourceId), eq(attachments.conversationId, conversationId)),
        )
        .limit(1);
      if (!attachmentRow) {
        throw new BadRequestException(`引用的附件不存在或不属于当前会话：${ref.sourceId}`);
      }
      const excerpt = (ref.excerpt ?? attachmentRow.contentText).slice(
        0,
        MAX_REFERENCE_EXCERPT_CHARS,
      );
      resolved.push({
        id,
        kind: 'attachment',
        sourceId: attachmentRow.id,
        label: ref.label?.trim() || attachmentRow.name,
        ...(excerpt ? { excerpt } : {}),
        ...(ref.locator ? { locator: ref.locator } : {}),
      });
    }
    return fitContextReferencesToBudget(resolved);
  }

  /** 读取真实 Run 执行记录并构建来源引用（仅使用持久化的快照、产物与输出） */
  private async loadRunCitationBundle(runId: string): Promise<{
    citations: ConversationCitationPartDto[];
    workflowName: string | null;
    runInput: Record<string, unknown> | null;
    runOutput: Record<string, unknown> | null;
  }> {
    const [runRow] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .limit(1);
    if (!runRow) {
      return { citations: [], workflowName: null, runInput: null, runOutput: null };
    }
    const [snapshot, artifactRows, workflowRows] = await Promise.all([
      this.eventStore.getSnapshot(runId).catch(() => null),
      this.db
        .select()
        .from(artifacts)
        .where(eq(artifacts.runId, runId))
        .orderBy(asc(artifacts.createdAt)),
      this.db
        .select({ name: workflows.name })
        .from(workflows)
        .where(eq(workflows.id, runRow.workflowId))
        .limit(1),
    ]);
    const runInput = (runRow.inputJson as Record<string, unknown> | null) ?? null;
    const runOutput = (runRow.outputJson as Record<string, unknown> | null) ?? null;
    const workflowName = workflowRows[0]?.name ?? null;
    const citations = buildRunCitations({
      runId,
      workflowName,
      snapshot,
      runOutput,
      artifacts: artifactRows.map((a) => ({
        id: a.id,
        runId: a.runId,
        nodeId: a.nodeId,
        attempt: a.attempt,
        name: a.name,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        version: a.version,
        contentText: a.contentText,
      })),
    });
    return { citations, workflowName, runInput, runOutput };
  }

  /** 回答完成后异步补充推荐追问；失败静默降级，不阻塞主回答，不产生额外工作流 */
  private scheduleSuggestedFollowups(params: {
    conversationId: string;
    messageId: string;
    answerText: string;
    runId?: string | null;
    workflowName?: string | null;
    runInput?: Record<string, unknown> | null;
    citations?: ConversationCitationPartDto[];
  }): void {
    if (!params.answerText.trim()) return;
    void Promise.resolve()
      .then(() => this.persistSuggestedFollowups(params))
      .catch(() => undefined);
  }

  private async persistSuggestedFollowups(params: {
    conversationId: string;
    messageId: string;
    answerText: string;
    runId?: string | null;
    workflowName?: string | null;
    runInput?: Record<string, unknown> | null;
    citations?: ConversationCitationPartDto[];
  }): Promise<void> {
    try {
      const [row] = await this.db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.id, params.messageId),
            eq(messages.conversationId, params.conversationId),
          ),
        )
        .limit(1);
      if (!row) return;
      const meta = (row.metadata as Record<string, unknown> | null) ?? {};
      // 已生成过推荐追问则不再重复请求或覆盖
      if (Array.isArray(meta.suggestedFollowups) && meta.suggestedFollowups.length > 0) return;
      let resolvedRunStatus: string | null = null;
      if (params.runId) {
        const [runRow] = await this.db
          .select({ status: workflowRuns.status })
          .from(workflowRuns)
          .where(eq(workflowRuns.id, params.runId))
          .limit(1);
        resolvedRunStatus = runRow?.status ?? null;
      }
      const followups = buildSuggestedFollowups({
        messageId: params.messageId,
        answerText: params.answerText,
        runId: params.runId ?? null,
        runStatus: resolvedRunStatus,
        workflowName: params.workflowName ?? null,
        runInput: params.runInput ?? null,
        citations: params.citations ?? [],
      });
      if (followups.length === 0) return;
      const [updated] = await this.db
        .update(messages)
        .set({ metadata: { ...meta, suggestedFollowups: followups } })
        .where(eq(messages.id, params.messageId))
        .returning();
      if (!updated) return;
      this.emitConversationEvent(params.conversationId, {
        type: 'message.updated',
        conversationId: params.conversationId,
        message: toMessageDto(updated),
      });
    } catch {
      // 推荐追问失败降级：不写入、不伪造问题，不影响原回答
    }
  }

  /** 幂等重放：同一 clientRequestId 已落库时直接返回既有消息与 Run，不重复写入或启动任务 */
  private async loadIdempotentSendResult(
    conversationId: string,
    userMsgId: string,
    assistantMsgId: string,
    expectedContent: string,
  ): Promise<{
    userMessage: MessageDto;
    assistantMessage: MessageDto;
    run: {
      runId: string;
      workflowId?: string;
      workflowVersionId?: string;
      dbosWorkflowId?: string;
    } | null;
  } | null> {
    const rows = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          inArray(messages.id, [userMsgId, assistantMsgId]),
        ),
      );
    const userRow = rows.find((r) => r.id === userMsgId);
    if (!userRow) return null;
    if (userRow.content !== expectedContent) {
      // 相同幂等键对应不同请求内容：拒绝复用，避免静默丢弃新内容
      throw new ConflictException('相同 clientRequestId 已被不同内容的请求使用');
    }
    const assistantRow = rows.find((r) => r.id === assistantMsgId);
    if (!assistantRow) {
      throw new ConflictException('相同请求正在处理中，请稍后重试');
    }
    const boundAttachmentRows = await this.db
      .select(ATTACHMENT_PREVIEW_SELECT)
      .from(attachments)
      .where(
        and(
          eq(attachments.conversationId, conversationId),
          inArray(attachments.messageId, [userMsgId, assistantMsgId]),
        ),
      );
    const userAttachmentDtos = boundAttachmentRows
      .filter((row) => row.messageId === userMsgId)
      .map(toAttachmentPreviewDto);
    const assistantAttachmentDtos = boundAttachmentRows
      .filter((row) => row.messageId === assistantMsgId)
      .map(toAttachmentPreviewDto);
    let run: {
      runId: string;
      workflowId?: string;
      workflowVersionId?: string;
      dbosWorkflowId?: string;
    } | null = null;
    if (assistantRow.runId) {
      const [runRow] = await this.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, assistantRow.runId))
        .limit(1);
      run = {
        runId: assistantRow.runId,
        ...(runRow
          ? {
              workflowId: runRow.workflowId,
              workflowVersionId: runRow.workflowVersionId,
              ...(runRow.dbosWorkflowId ? { dbosWorkflowId: runRow.dbosWorkflowId } : {}),
            }
          : {}),
      };
    }
    return {
      userMessage: toMessageDto(userRow, userAttachmentDtos),
      assistantMessage: toMessageDto(assistantRow, assistantAttachmentDtos),
      run,
    };
  }

  async sendMessage(conversationId: string, rawBody: unknown, actor?: RequestActor) {
    const parsed = SendMessageRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const [conv] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
    await this.assertConversationAccess(conversationId, actor);

    const intent: MessageIntent = parsed.data.intent ?? 'ask';
    const intentPolicy = resolveMessageIntentPolicy(intent);
    if (intent === 'execute' && parsed.data.confirmed !== true) {
      throw new BadRequestException('执行类操作必须经用户明确确认后才能发送');
    }
    const clientRequestId = parsed.data.clientRequestId?.trim() || null;
    const explicitInput = parsed.data.input;
    const hasExplicitInput = Boolean(explicitInput && Object.keys(explicitInput).length > 0);

    if (intentPolicy === 'read_only') {
      if (hasExplicitInput) {
        throw new BadRequestException('只读操作不允许携带结构化执行输入，避免触发业务流程');
      }
      if (resolveAgentProviderMode() === 'workbench') {
        // Workbench 平台主 Agent 可自行调用远端 Action，Studio 无法保证只读隔离；
        // 在平台提供只读执行约束前安全禁用，不用 Prompt 约束冒充权限控制。
        throw new ForbiddenException(
          '当前 Workbench 运行模式暂不支持只读隔离执行，该只读操作已安全禁用',
        );
      }
    }

    const storedApp = await this.applicationsService.getById(conv.applicationId);
    const app = this.applicationsService.resolveRuntimeApplication(storedApp);

    const userMsgId = clientRequestId
      ? deriveIdempotentMessageId(conversationId, clientRequestId, 'user')
      : `msg_${crypto.randomUUID().slice(0, 12)}`;
    const assistantMsgId = clientRequestId
      ? deriveIdempotentMessageId(conversationId, clientRequestId, 'assistant')
      : `msg_${crypto.randomUUID().slice(0, 12)}`;

    if (clientRequestId) {
      const replayed = await this.loadIdempotentSendResult(
        conversationId,
        userMsgId,
        assistantMsgId,
        parsed.data.content,
      );
      if (replayed) return replayed;
    }

    const attachmentIds = parsed.data.attachmentIds ?? [];
    let pendingAttachmentRows: Array<typeof attachments.$inferSelect> = [];
    if (attachmentIds.length > 0) {
      pendingAttachmentRows = await this.db
        .select()
        .from(attachments)
        .where(
          and(
            eq(attachments.conversationId, conversationId),
            inArray(attachments.id, attachmentIds),
          ),
        );
      if (pendingAttachmentRows.length !== attachmentIds.length) {
        throw new BadRequestException('部分附件不存在或不属于当前会话');
      }
    }

    const resolvedReferences = await this.resolveReferences(
      conversationId,
      parsed.data.references ?? [],
    );

    const userMetadata: Record<string, unknown> = {
      ...(explicitInput ?? {}),
      intent,
      ...(resolvedReferences.length > 0 ? { references: resolvedReferences } : {}),
      ...(clientRequestId ? { clientRequestId } : {}),
    };

    const insertedUsers = await this.db
      .insert(messages)
      .values({
        id: userMsgId,
        conversationId,
        role: 'user',
        content: parsed.data.content,
        runId: null,
        metadata: userMetadata,
      })
      .onConflictDoNothing()
      .returning();

    if (insertedUsers.length === 0) {
      // 并发重复提交命中主键唯一约束：直接复用已写入的同一逻辑请求结果
      const replayed = await this.loadIdempotentSendResult(
        conversationId,
        userMsgId,
        assistantMsgId,
        parsed.data.content,
      );
      if (replayed) return replayed;
      throw new ConflictException('相同请求正在处理中，请稍后重试');
    }
    const userMessage = insertedUsers[0]!;

    let boundAttachments: AttachmentRefDto[] = [];
    let attachmentContexts: MainAgentAttachmentContext[] = [];
    if (pendingAttachmentRows.length > 0) {
      await this.db
        .update(attachments)
        .set({ messageId: userMsgId })
        .where(inArray(attachments.id, pendingAttachmentRows.map((r) => r.id)));
      boundAttachments = pendingAttachmentRows.map((r) => ({
        ...toAttachmentDto(r),
        messageId: userMsgId,
      }));
      const selectedModel = parsed.data.modelOptions?.modelId
        ? await this.modelsService.getModel(parsed.data.modelOptions.modelId)
        : null;
      const visionActive =
        Boolean(selectedModel?.capabilities.vision) &&
        parsed.data.modelOptions?.enableVision !== false;

      attachmentContexts = pendingAttachmentRows.map((r) => ({
        id: r.id,
        name: r.name,
        mimeType: r.mimeType,
        sizeBytes: r.sizeBytes,
        previewText: r.contentText.slice(0, 600),
        ...(visionActive && r.mimeType.toLowerCase().startsWith('image/') && r.contentBase64
          ? { imageDataUrl: `data:${r.mimeType};base64,${r.contentBase64}` }
          : {}),
      }));
    }

    const userMsgDto = toMessageDto(userMessage, boundAttachments);
    this.emitConversationEvent(conversationId, {
      type: 'message.created',
      conversationId,
      message: userMsgDto,
    });

    // 显式结构化输入可直接触发主工作流；普通对话与附件对话统一交给主 Agent 决策
    if (hasExplicitInput) {
      const run = await this.runsService.startWorkflowRun({
        workflowId: app.workflowId,
        versionId: app.publishedVersionId ?? undefined,
        input: {
          requirement: parsed.data.content,
          ...(attachmentContexts.length > 0
            ? {
                attachments: attachmentContexts.map((a) => ({
                  id: a.id,
                  name: a.name,
                  mimeType: a.mimeType,
                  sizeBytes: a.sizeBytes,
                })),
              }
            : {}),
          ...(explicitInput ?? {}),
        },
        triggerSource: 'portal',
        applicationId: app.id,
        conversationId,
        triggeredByMessageId: userMsgId,
      });

      const initialAssistantText = `已收到您的任务，正在协调「${app.name}」多智能体团队为您处理并实时汇报进度。`;
      const [assistantMessage] = await this.db
        .insert(messages)
        .values({
          id: assistantMsgId,
          conversationId,
          role: 'assistant',
          content: initialAssistantText,
          runId: run.runId,
          metadata: {
            status: 'running',
            applicationId: app.id,
            replyToMessageId: userMsgId,
            ...(clientRequestId ? { clientRequestId } : {}),
          },
        })
        .returning();

      await this.db
        .update(conversations)
        .set({
          updatedAt: new Date(),
          ...(conv.title === '新对话'
            ? {
                title:
                  parsed.data.content.trim().slice(0, 40) ||
                  (attachmentContexts?.some((a) => a.mimeType.startsWith('image/'))
                    ? '图片内容识别'
                    : '附件分析'),
              }
            : {}),
        })
        .where(eq(conversations.id, conversationId));

      const assistantMsgDto = toMessageDto(assistantMessage!);
      this.emitConversationEvent(conversationId, {
        type: 'message.created',
        conversationId,
        message: assistantMsgDto,
      });

      return {
        userMessage: userMsgDto,
        assistantMessage: assistantMsgDto,
        run,
      };
    }

    // Main Agent orchestration path
    const partId = `part_reply_${assistantMsgId}`;
    const initialParts: ConversationMessagePartDto[] = [{ kind: 'text', id: partId, text: '' }];
    const [initialAssistant] = await this.db
      .insert(messages)
      .values({
        id: assistantMsgId,
        conversationId,
        role: 'assistant',
        content: '',
        runId: null,
        metadata: {
          status: 'streaming',
          applicationId: app.id,
          replyToMessageId: userMsgId,
          ...(clientRequestId ? { clientRequestId } : {}),
          parts: initialParts,
        },
      })
      .returning();

    this.emitConversationEvent(conversationId, {
      type: 'message.created',
      conversationId,
      message: toMessageDto(initialAssistant!),
    });

    const controller = new AbortController();
    this.activeTurns.set(conversationId, controller);
    const parts: ConversationMessagePartDto[] = [{ kind: 'text', id: partId, text: '' }];
    let finalText = '';
    let resolvedSessionCode = conv.mainAgentSessionCode ?? null;
    let interactionRequired = false;
    let modelGeneratedFollowups: string[] | undefined;
    let producedOutputAttachments: AttachmentRefDto[] = [];
    let getStartedRun:
      | (() => {
          runId: string;
          workflowId: string;
          workflowVersionId: string;
          workflowName: string;
          callId: string;
          toolName: string;
        } | null)
      | undefined;

    try {
      const [historyRows, capabilities, tools, runDigests] = await Promise.all([
        this.db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conversationId))
          .orderBy(asc(messages.createdAt)),
        this.workflowToolAdapter.resolveApplicationCapabilities(app.id),
        this.workflowToolAdapter.compileToolsForApplication(app.id),
        this.workflowToolAdapter.buildRunDigests(conversationId),
      ]);

      const toolPolicy: ToolExecutionPolicy = intentPolicy === 'read_only' ? 'read_only' : 'full';
      const toolExec = this.createToolExecutor(
        app.id,
        conversationId,
        capabilities,
        actor,
        attachmentContexts,
        toolPolicy,
      );
      const { executor } = toolExec;
      getStartedRun = toolExec.getStartedRun;

      const resolvedModel =
        resolveAgentProviderMode() === 'sandbox'
          ? await this.modelsService.resolveRuntimeModel(parsed.data.modelOptions).catch(() => null)
          : null;

      const adapter = this.resolveMainAgentAdapter();
      const result = await adapter.runTurn(
        {
          idempotencyKey: `turn:${conversationId}:${assistantMsgId}`,
          conversationId,
          agentRef: app.mainAgentId ?? 'main-agent',
          sessionCode: conv.mainAgentSessionCode ?? null,
          systemInstruction: this.buildSystemInstruction(app),
          history: historyRows
            .filter((r) => r.id !== assistantMsgId && (r.role === 'user' || r.role === 'assistant'))
            .map((r) => ({
              role: r.role as 'user' | 'assistant',
              content:
                r.role === 'user' && !r.content.trim()
                  ? '请结合我上传的附件内容进行分析并回复。'
                  : r.content,
            })),
          runDigests,
          tools: [...tools, READ_ATTACHMENT_TOOL],
          attachments: attachmentContexts,
          references: resolvedReferences,
          intent,
          ...(parsed.data.modelOptions ? { modelOptions: parsed.data.modelOptions } : {}),
          ...(resolvedModel
            ? {
                resolvedModel: {
                  modelId: resolvedModel.modelId,
                  baseUrl: resolvedModel.baseUrl,
                  apiKey: resolvedModel.apiKey,
                  ...(resolvedModel.reasoningEffort
                    ? { reasoningEffort: resolvedModel.reasoningEffort }
                    : {}),
                  enableVision: resolvedModel.enableVision,
                  capabilities: {
                    vision: resolvedModel.capabilities.vision,
                    reasoning: resolvedModel.capabilities.reasoning,
                    tools: resolvedModel.capabilities.tools,
                  },
                },
              }
            : {}),
          trigger: 'user_message',
          ...(pendingAttachmentRows.length > 0
            ? {
                nativeContext: {
                  workspaceInputs: pendingAttachmentRows.map((row) => ({
                    name: row.name,
                    ...(row.contentBase64
                      ? { contentBase64: row.contentBase64 }
                      : { contentText: row.contentText }),
                  })),
                },
              }
            : {}),
        },
        executor,
        async (ev) => {
          if (ev.type === 'session') {
            resolvedSessionCode = ev.sessionCode;
          } else if (ev.type === 'text_delta') {
            finalText += ev.text;
            const textPart = appendTextDeltaToParts(parts, assistantMsgId, ev.text);
            this.emitConversationEvent(conversationId, {
              type: 'message.delta',
              conversationId,
              messageId: assistantMsgId,
              partId: textPart.id,
              delta: ev.text,
            });
          } else if (ev.type === 'tool_call_requested') {
            const tcPart: ConversationMessagePartDto = {
              kind: 'tool_call',
              callId: ev.callId,
              toolName: ev.toolName,
              status: 'running',
              args: ev.args,
            };
            const existingIdx = parts.findIndex(
              (p) => p.kind === 'tool_call' && p.callId === ev.callId,
            );
            if (existingIdx >= 0) parts[existingIdx] = tcPart;
            else parts.push(tcPart);
            this.emitConversationEvent(conversationId, {
              type: 'message.tool_call',
              conversationId,
              messageId: assistantMsgId,
              part: tcPart,
            });
          } else if (ev.type === 'tool_call_resolved') {
            const idx = parts.findIndex(
              (p) => p.kind === 'tool_call' && p.callId === ev.callId,
            );
            const existing = idx >= 0 ? parts[idx] : undefined;
            const tcPart: ConversationMessagePartDto = {
              kind: 'tool_call',
              callId: ev.callId,
              toolName: ev.toolName,
              status: 'completed',
              ...(existing?.kind === 'tool_call' && existing.args !== undefined
                ? { args: existing.args }
                : {}),
              result: ev.result,
              ...(ev.runId ? { runId: ev.runId } : {}),
            };
            if (idx >= 0) parts[idx] = tcPart;
            else parts.push(tcPart);
            this.emitConversationEvent(conversationId, {
              type: 'message.tool_call',
              conversationId,
              messageId: assistantMsgId,
              part: tcPart,
            });
          }
        },
        controller.signal,
      );
      if (!finalText && result.finalText) {
        finalText = result.finalText;
        const textPart = parts[0];
        if (textPart && textPart.kind === 'text') textPart.text = result.finalText;
      }
      if (result.sessionCode) {
        resolvedSessionCode = result.sessionCode;
      }
      if (result.interactionRequired) {
        interactionRequired = true;
      }
      if (result.followups !== undefined) {
        modelGeneratedFollowups = result.followups;
      }
      if (result.outputs && result.outputs.length > 0) {
        producedOutputAttachments = await this.persistAssistantOutputs(
          conversationId,
          assistantMsgId,
          result.outputs,
        );
      }
    } catch (error) {
      const isCancelled =
        error instanceof AgentInvocationCancelledError || controller.signal.aborted;
      const errMsg = error instanceof Error ? error.message : String(error);
      // 对外展示友好中文，原始错误保留在 metadata.error 与日志中供排查
      const nextText = isCancelled
        ? finalText.trim() || '已停止生成。'
        : finalText.trim()
          ? `${finalText}\n\n[生成中断，请稍后重试]`
          : '生成失败，请稍后重试';
      const textPart = parts[0];
      if (textPart && textPart.kind === 'text') {
        textPart.text = nextText;
      }
      const [failedAssistant] = await this.db
        .update(messages)
        .set({
          content: nextText,
          runId: null,
          metadata: {
            status: isCancelled ? 'completed' : 'failed',
            applicationId: app.id,
            replyToMessageId: userMsgId,
            ...(clientRequestId ? { clientRequestId } : {}),
            ...(isCancelled ? { cancelled: true } : { error: errMsg }),
            parts,
          },
        })
        .where(eq(messages.id, assistantMsgId))
        .returning();

      const assistantMsgDto = toMessageDto(failedAssistant!);
      this.emitConversationEvent(conversationId, {
        type: 'message.completed',
        conversationId,
        message: assistantMsgDto,
      });

      if (isCancelled) {
        return {
          userMessage: userMsgDto,
          assistantMessage: assistantMsgDto,
          run: null,
        };
      }

      throw error instanceof HttpException
        ? error
        : new InternalServerErrorException(MAIN_AGENT_FAILURE_MESSAGE);
    } finally {
      this.activeTurns.delete(conversationId);
    }

    const startedRun = getStartedRun?.() ?? null;
    if (startedRun) {
      const wfPart: Extract<ConversationMessagePartDto, { kind: 'workflow_call' }> = {
        kind: 'workflow_call',
        callId: startedRun.callId,
        toolName: startedRun.toolName,
        runId: startedRun.runId,
        workflowId: startedRun.workflowId,
        workflowName: startedRun.workflowName,
        status: 'running',
      };
      parts.push(wfPart);
      this.emitConversationEvent(conversationId, {
        type: 'message.workflow_started',
        conversationId,
        messageId: assistantMsgId,
        runId: startedRun.runId,
        workflowId: startedRun.workflowId,
        workflowName: startedRun.workflowName,
        part: wfPart,
      });
    }

    const persistedFollowups: SuggestedFollowup[] | undefined =
      modelGeneratedFollowups !== undefined
        ? modelGeneratedFollowups.slice(0, MAX_SUGGESTED_FOLLOWUPS).map((text, idx) => ({
            id: `${assistantMsgId}_m_${idx + 1}`,
            label: text.slice(0, 60),
            prompt: text,
            intent: 'ask' as const,
          }))
        : startedRun
          ? undefined
          : (() => {
              // 模型未返回追问（如无密钥环境的确定性回复）时，复用规则化追问兜底，避免产品能力随模型可用性漂移
              const fallback = buildSuggestedFollowups({
                messageId: assistantMsgId,
                answerText: finalText,
                runId: null,
                citations: [],
              });
              return fallback.length > 0 ? fallback : undefined;
            })();

    const [updatedAssistant] = await this.db
      .update(messages)
      .set({
        content: finalText,
        runId: startedRun?.runId ?? null,
        metadata: {
          status: startedRun ? 'running' : 'completed',
          applicationId: app.id,
          replyToMessageId: userMsgId,
          ...(clientRequestId ? { clientRequestId } : {}),
          ...(interactionRequired ? { interactionRequired: true } : {}),
          ...(persistedFollowups !== undefined ? { suggestedFollowups: persistedFollowups } : {}),
          parts,
        },
      })
      .where(eq(messages.id, assistantMsgId))
      .returning();

    await this.db
      .update(conversations)
      .set({
        updatedAt: new Date(),
        ...(conv.title === '新对话'
          ? {
              title:
                parsed.data.content.trim().slice(0, 40) ||
                (attachmentContexts?.some((a) => a.mimeType.startsWith('image/'))
                  ? '图片内容识别'
                  : '附件分析'),
            }
          : {}),
        ...(resolvedSessionCode && resolvedSessionCode !== conv.mainAgentSessionCode
          ? { mainAgentSessionCode: resolvedSessionCode }
          : {}),
      })
      .where(eq(conversations.id, conversationId));

    const assistantMsgDto = toMessageDto(updatedAssistant!, producedOutputAttachments);
    this.emitConversationEvent(conversationId, {
      type: 'message.completed',
      conversationId,
      message: assistantMsgDto,
    });

    return {
      userMessage: userMsgDto,
      assistantMessage: assistantMsgDto,
      run: startedRun
        ? {
            runId: startedRun.runId,
            workflowId: startedRun.workflowId,
            workflowVersionId: startedRun.workflowVersionId,
          }
        : null,
    };
  }

  async attachExternalWorkflowRun(params: {
    conversationId: string;
    runId: string;
    workflowId: string;
    workflowName: string;
    toolName: string;
    callId?: string;
  }): Promise<boolean> {
    const [conv] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, params.conversationId))
      .limit(1);
    if (!conv) return false;

    const callId = params.callId ?? `ext_${crypto.randomUUID().slice(0, 8)}`;
    const wfPart: Extract<ConversationMessagePartDto, { kind: 'workflow_call' }> = {
      kind: 'workflow_call',
      callId,
      toolName: params.toolName,
      runId: params.runId,
      workflowId: params.workflowId,
      workflowName: params.workflowName,
      status: 'running',
    };

    const [latestAssistant] = await this.db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, params.conversationId),
          eq(messages.role, 'assistant'),
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(1);

    let messageId: string;
    if (latestAssistant) {
      messageId = latestAssistant.id;
      const meta = (latestAssistant.metadata as Record<string, unknown> | null) ?? {};
      const existingParts = Array.isArray(meta.parts)
        ? (meta.parts as ConversationMessagePartDto[])
        : [];
      const alreadyAttached = existingParts.some(
        (p) => p.kind === 'workflow_call' && p.runId === params.runId,
      );
      if (!alreadyAttached) {
        const nextParts = [...existingParts, wfPart];
        await this.db
          .update(messages)
          .set({
            runId: latestAssistant.runId ?? params.runId,
            metadata: {
              ...meta,
              status: 'running',
              parts: nextParts,
            },
          })
          .where(eq(messages.id, latestAssistant.id));
      }
    } else {
      messageId = `msg_${crypto.randomUUID().slice(0, 12)}`;
      await this.db.insert(messages).values({
        id: messageId,
        conversationId: params.conversationId,
        role: 'assistant',
        content: `已启动工作流「${params.workflowName}」。`,
        runId: params.runId,
        metadata: {
          status: 'running',
          parts: [wfPart],
        },
      });
    }

    this.emitConversationEvent(params.conversationId, {
      type: 'message.workflow_started',
      conversationId: params.conversationId,
      messageId,
      runId: params.runId,
      workflowId: params.workflowId,
      workflowName: params.workflowName,
      part: wfPart,
    });

    return true;
  }

  async handleWorkflowWakeup(payload: ConversationWakeupPayload): Promise<void> {
    if (this.pendingWakeupKeys.has(payload.wakeupKey)) {
      return;
    }
    this.pendingWakeupKeys.add(payload.wakeupKey);

    try {
      const [runRow] = await this.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, payload.runId))
        .limit(1);
      if (!runRow?.conversationId) {
        return;
      }
      const conversationId = runRow.conversationId;

      const [existingWakeup] = await this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, conversationId),
            sql`${messages.metadata}->>'wakeupKey' = ${payload.wakeupKey}`,
          ),
        )
        .limit(1);
      if (existingWakeup) {
        return;
      }

      const [claimed] = await this.db
        .insert(conversationWakeups)
        .values({
          wakeupKey: payload.wakeupKey,
          conversationId,
          runId: payload.runId,
          eventType: payload.eventType,
          status: 'processing',
          attempts: 1,
          updatedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning({ wakeupKey: conversationWakeups.wakeupKey });

      if (!claimed) {
        const [existingRow] = await this.db
          .select()
          .from(conversationWakeups)
          .where(eq(conversationWakeups.wakeupKey, payload.wakeupKey))
          .limit(1);
        if (!existingRow || existingRow.status !== 'failed') {
          return;
        }
        await this.db
          .update(conversationWakeups)
          .set({
            status: 'processing',
            attempts: existingRow.attempts + 1,
            updatedAt: new Date(),
          })
          .where(eq(conversationWakeups.wakeupKey, payload.wakeupKey));
      }

      const [conv] = await this.db
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1);
      if (!conv) {
        return;
      }

      const storedApp = await this.applicationsService.getById(conv.applicationId);
      const app = this.applicationsService.resolveRuntimeApplication(storedApp);
      const [historyRows, capabilities, tools, runDigests] = await Promise.all([
        this.db
          .select()
          .from(messages)
          .where(eq(messages.conversationId, conversationId))
          .orderBy(asc(messages.createdAt)),
        this.workflowToolAdapter.resolveApplicationCapabilities(app.id),
        this.workflowToolAdapter.compileToolsForApplication(app.id),
        this.workflowToolAdapter.buildRunDigests(conversationId),
      ]);

      // 流程唤醒的自动汇报是只读汇总：禁止在汇总过程中启动新流程或产生业务写入
      const { executor } = this.createToolExecutor(
        app.id,
        conversationId,
        capabilities,
        undefined,
        undefined,
        'read_only',
      );
      const summaryMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
      const partId = `part_wakeup_${summaryMsgId}`;
      const initialParts: ConversationMessagePartDto[] = [
        {
          kind: 'text',
          id: partId,
          phase: 'conclusion',
          sourceRunId: payload.runId,
          text: '',
        },
      ];

      const [placeholder] = await this.db
        .insert(messages)
        .values({
          id: summaryMsgId,
          conversationId,
          role: 'assistant',
          content: '',
          runId: null,
          metadata: {
            status: 'streaming',
            kind: 'wakeup_summary',
            wakeupKey: payload.wakeupKey,
            sourceRunId: payload.runId,
            sourceEventType: payload.eventType,
            applicationId: app.id,
            parts: initialParts,
          },
        })
        .returning();

      if (placeholder) {
        this.emitConversationEvent(conversationId, {
          type: 'message.created',
          conversationId,
          message: toMessageDto(placeholder),
        });
      }

      let finalText = '';
      let resolvedSessionCode = conv.mainAgentSessionCode ?? null;
      let interactionRequired = false;

      try {
        const adapter = this.resolveMainAgentAdapter();
        const result = await adapter.runTurn(
          {
            idempotencyKey: payload.wakeupKey,
            conversationId,
            agentRef: app.mainAgentId ?? 'main-agent',
            sessionCode: conv.mainAgentSessionCode ?? null,
            systemInstruction: this.buildSystemInstruction(app),
            history: historyRows
              .filter((r) => r.role === 'user' || r.role === 'assistant')
              .map((r) => ({ role: r.role as 'user' | 'assistant', content: r.content })),
            runDigests,
            tools,
            trigger: 'workflow_wakeup',
            wakeupContext: {
              runId: payload.runId,
              eventType: payload.eventType,
              seq: runRow.latestSeq,
            },
          },
          executor,
          async (ev) => {
            if (ev.type === 'session') {
              resolvedSessionCode = ev.sessionCode;
            } else if (ev.type === 'text_delta') {
              finalText += ev.text;
              this.emitConversationEvent(conversationId, {
                type: 'message.delta',
                conversationId,
                messageId: summaryMsgId,
                partId,
                delta: ev.text,
              });
            }
          },
        );

        if (!finalText && result.finalText) {
          finalText = result.finalText;
        }
        if (result.sessionCode) {
          resolvedSessionCode = result.sessionCode;
        }
        if (result.interactionRequired) {
          interactionRequired = true;
        }

        if (resolvedSessionCode && resolvedSessionCode !== conv.mainAgentSessionCode) {
          await this.db
            .update(conversations)
            .set({ mainAgentSessionCode: resolvedSessionCode, updatedAt: new Date() })
            .where(eq(conversations.id, conversationId));
        }

        const citationBundle = await this.loadRunCitationBundle(payload.runId).catch(() => null);
        const citations = citationBundle?.citations ?? [];
        const completedParts: ConversationMessagePartDto[] = [
          {
            kind: 'text',
            id: partId,
            phase: 'conclusion',
            sourceRunId: payload.runId,
            text: finalText,
          },
          ...citations,
        ];

        const [updated] = await this.db
          .update(messages)
          .set({
            content: finalText,
            metadata: {
              status: 'completed',
              kind: 'wakeup_summary',
              wakeupKey: payload.wakeupKey,
              sourceRunId: payload.runId,
              sourceEventType: payload.eventType,
              applicationId: app.id,
              ...(interactionRequired ? { interactionRequired: true } : {}),
              parts: completedParts,
            },
          })
          .where(eq(messages.id, summaryMsgId))
          .returning();

        if (updated) {
          await this.db
            .update(conversationWakeups)
            .set({
              status: 'completed',
              messageId: summaryMsgId,
              updatedAt: new Date(),
            })
            .where(eq(conversationWakeups.wakeupKey, payload.wakeupKey));
          this.emitConversationEvent(conversationId, {
            type: 'message.completed',
            conversationId,
            message: toMessageDto(updated),
          });
          this.scheduleSuggestedFollowups({
            conversationId,
            messageId: summaryMsgId,
            answerText: finalText,
            runId: payload.runId,
            workflowName: citationBundle?.workflowName ?? null,
            runInput: citationBundle?.runInput ?? null,
            citations,
          });
        }
      } catch (err) {
        await this.db
          .update(conversationWakeups)
          .set({
            status: 'failed',
            lastError: err instanceof Error ? err.message : String(err),
            updatedAt: new Date(),
          })
          .where(eq(conversationWakeups.wakeupKey, payload.wakeupKey))
          .catch(() => undefined);
        const [failed] = await this.db
          .update(messages)
          .set({
            content: finalText || '后台工作流状态已更新，请查看运行详情。',
            metadata: {
              status: 'failed',
              kind: 'wakeup_summary',
              wakeupKey: payload.wakeupKey,
              sourceRunId: payload.runId,
              sourceEventType: payload.eventType,
              applicationId: app.id,
              parts: [
                {
                  kind: 'text',
                  id: partId,
                  phase: 'conclusion',
                  sourceRunId: payload.runId,
                  text: finalText || '后台工作流状态已更新，请查看运行详情。',
                },
              ],
            },
          })
          .where(eq(messages.id, summaryMsgId))
          .returning();
        if (failed) {
          this.emitConversationEvent(conversationId, {
            type: 'message.completed',
            conversationId,
            message: toMessageDto(failed),
          });
        }
      }
    } catch {
      // Never let automatic wakeup errors fail workflow execution
    } finally {
      this.pendingWakeupKeys.delete(payload.wakeupKey);
    }
  }

  async resummarizeRun(conversationId: string, runId: string, actor?: RequestActor) {
    const [conv] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }
    const [runRow] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .limit(1);
    if (!runRow || (runRow.conversationId && runRow.conversationId !== conversationId)) {
      throw new NotFoundException(`Run ${runId} not found in conversation ${conversationId}`);
    }

    const storedApp = await this.applicationsService.getById(conv.applicationId);
    const app = this.applicationsService.resolveRuntimeApplication(storedApp);

    const [historyRows, capabilities, tools, runDigests] = await Promise.all([
      this.db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(asc(messages.createdAt)),
      this.workflowToolAdapter.resolveApplicationCapabilities(app.id),
      this.workflowToolAdapter.compileToolsForApplication(app.id),
      this.workflowToolAdapter.buildRunDigests(conversationId),
    ]);

    // 重新汇总历史执行只读取既有结果，不允许触发新的业务流程
    const { executor } = this.createToolExecutor(
      app.id,
      conversationId,
      capabilities,
      actor,
      undefined,
      'read_only',
    );
    const summaryMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    const partId = `part_resummarize_${summaryMsgId}`;

    const eventType =
      runRow.status === 'failed'
        ? 'workflow.failed'
        : runRow.status === 'waiting_human'
          ? 'human_task.created'
          : 'workflow.completed';

    const adapter = this.resolveMainAgentAdapter();
    let resolvedSessionCode = conv.mainAgentSessionCode ?? null;
    const result = await adapter.runTurn(
      {
        idempotencyKey: `resummarize:${runId}:${summaryMsgId}`,
        conversationId,
        agentRef: app.mainAgentId ?? 'main-agent',
        sessionCode: conv.mainAgentSessionCode ?? null,
        systemInstruction: this.buildSystemInstruction(app),
        history: historyRows
          .filter((r) => r.role === 'user' || r.role === 'assistant')
          .map((r) => ({ role: r.role as 'user' | 'assistant', content: r.content })),
        runDigests,
        tools,
        trigger: 'workflow_wakeup',
        wakeupContext: { runId, eventType, seq: runRow.latestSeq },
      },
      executor,
      async (ev) => {
        if (ev.type === 'session') {
          resolvedSessionCode = ev.sessionCode;
        }
      },
    );
    if (result.sessionCode) {
      resolvedSessionCode = result.sessionCode;
    }
    if (resolvedSessionCode && resolvedSessionCode !== conv.mainAgentSessionCode) {
      await this.db
        .update(conversations)
        .set({ mainAgentSessionCode: resolvedSessionCode, updatedAt: new Date() })
        .where(eq(conversations.id, conversationId));
    }

    const citationBundle = await this.loadRunCitationBundle(runId).catch(() => null);
    const citations = citationBundle?.citations ?? [];
    const parts: ConversationMessagePartDto[] = [
      { kind: 'text', id: partId, phase: 'conclusion', sourceRunId: runId, text: result.finalText },
      ...citations,
    ];
    const [inserted] = await this.db
      .insert(messages)
      .values({
        id: summaryMsgId,
        conversationId,
        role: 'assistant',
        content: result.finalText,
        runId: null,
        metadata: {
          status: 'completed',
          kind: 'wakeup_summary',
          resummarized: true,
          sourceRunId: runId,
          applicationId: app.id,
          ...(result.interactionRequired ? { interactionRequired: true } : {}),
          parts,
        },
      })
      .returning();

    const dto = toMessageDto(inserted!);
    this.emitConversationEvent(conversationId, {
      type: 'message.created',
      conversationId,
      message: dto,
    });
    this.scheduleSuggestedFollowups({
      conversationId,
      messageId: summaryMsgId,
      answerText: result.finalText,
      runId,
      workflowName: citationBundle?.workflowName ?? null,
      runInput: citationBundle?.runInput ?? null,
      citations,
    });
    return { message: dto };
  }
}
