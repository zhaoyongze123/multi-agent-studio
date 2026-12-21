import crypto from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  CreateConversationRequestSchema,
  MessageFeedbackRequestSchema,
  SendMessageRequestSchema,
  UpdateConversationRequestSchema,
  UploadAttachmentRequestSchema,
  type AttachmentRefDto,
  type ConversationDto,
  type ConversationMessagePartDto,
  type ConversationStreamEvent,
  type MessageDto,
} from '@studio/contracts';
import type {
  ConversationToolDefinition,
  MainAgentAdapter,
  MainAgentAttachmentContext,
  MainAgentToolExecutor,
} from '@studio/agent-protocol';
import { resolveAgentProviderMode } from '../adapters/provider-config.js';
import { TestMainAgentAdapter } from '../adapters/test-main-agent.adapter.js';
import { WorkbenchMainAgentAdapter } from '../adapters/workbench-main-agent.adapter.js';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import {
  attachments,
  conversations,
  messages,
  workflowRuns,
} from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
import type { ConversationWakeupPayload } from '../runtime/runtime-bridge.js';
import { ApplicationsService } from './applications.service.js';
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

// 会话附件读取工具：主 Agent 自主决定是否读取附件文本，而不是绕过主 Agent 直接触发工作流
const READ_ATTACHMENT_TOOL: ConversationToolDefinition = {
  name: 'read_attachment',
  description: '读取当前会话中用户上传附件的文本内容，用于理解文件后再决定直接回答或调用工作流。',
  kind: 'attachment_read',
  parametersSchema: {
    type: 'object',
    properties: {
      attachmentId: { type: 'string', description: '附件 ID（如 att_xxxx）' },
    },
    required: ['attachmentId'],
  },
};

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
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
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as MessageDto['role'],
    content: row.content,
    runId: row.runId ?? null,
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    attachments: msgAttachments,
    createdAt: row.createdAt.toISOString(),
  };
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
    private readonly testMainAgentAdapter: TestMainAgentAdapter,
    private readonly workbenchMainAgentAdapter: WorkbenchMainAgentAdapter,
  ) {}

  private resolveMainAgentAdapter(): MainAgentAdapter {
    return resolveAgentProviderMode() === 'sandbox'
      ? this.testMainAgentAdapter
      : this.workbenchMainAgentAdapter;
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
    if (
      conv.createdBy !== actor.userId &&
      conv.createdBy !== 'user' &&
      conv.createdBy !== 'system'
    ) {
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
    return { ok: true, cancelled: false };
  }

  private createToolExecutor(
    applicationId: string,
    conversationId: string,
    capabilities: Awaited<ReturnType<WorkflowToolAdapter['resolveApplicationCapabilities']>>,
    actor?: RequestActor,
    attachmentContexts?: MainAgentAttachmentContext[],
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
            return { result: { error: `Attachment ${attachmentId} not found in this conversation` } };
          }
          const contentText = row.contentText ?? '';
          const truncated = contentText.length > 8000;
          return {
            result: {
              attachmentId: row.id,
              name: row.name,
              mimeType: row.mimeType,
              sizeBytes: row.sizeBytes,
              contentText: truncated ? contentText.slice(0, 8000) : contentText,
              truncated,
              ...(contentText.length === 0
                ? { error: '该附件为二进制文件，无法直接以文本读取' }
                : {}),
            },
          };
        }

        const cap = capabilities.find((c) => c.toolName === toolName);
        if (cap) {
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

  async listByApplication(applicationId: string): Promise<ConversationDto[]> {
    await this.applicationsService.getById(applicationId);
    const rows = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.applicationId, applicationId))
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
      throw new BadRequestException(`附件大小超过上限（${MAX_ATTACHMENT_BYTES} 字节）`);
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

    const storedApp = await this.applicationsService.getById(conv.applicationId);
    const app = this.applicationsService.resolveRuntimeApplication(storedApp);
    if (
      actor &&
      actor.role === 'end_user' &&
      conv.createdBy !== actor.userId &&
      conv.createdBy !== 'user' &&
      conv.createdBy !== 'system'
    ) {
      throw new ForbiddenException('无权访问其他用户的会话');
    }
    const userMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    const assistantMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;

    const attachmentIds = parsed.data.attachmentIds ?? [];
    let boundAttachments: AttachmentRefDto[] = [];
    let attachmentContexts: MainAgentAttachmentContext[] = [];

    if (attachmentIds.length > 0) {
      const attRows = await this.db
        .select()
        .from(attachments)
        .where(
          and(
            eq(attachments.conversationId, conversationId),
            inArray(attachments.id, attachmentIds),
          ),
        );
      if (attRows.length > 0) {
        await this.db
          .update(attachments)
          .set({ messageId: userMsgId })
          .where(inArray(attachments.id, attRows.map((r) => r.id)));
        boundAttachments = attRows.map((r) => ({
          ...toAttachmentDto(r),
          messageId: userMsgId,
        }));
        attachmentContexts = attRows.map((r) => ({
          id: r.id,
          name: r.name,
          mimeType: r.mimeType,
          sizeBytes: r.sizeBytes,
          previewText: r.contentText.slice(0, 600),
        }));
      }
    }

    const [userMessage] = await this.db
      .insert(messages)
      .values({
        id: userMsgId,
        conversationId,
        role: 'user',
        content: parsed.data.content,
        runId: null,
        metadata: parsed.data.input ?? null,
      })
      .returning();

    const userMsgDto = toMessageDto(userMessage!, boundAttachments);
    this.emitConversationEvent(conversationId, {
      type: 'message.created',
      conversationId,
      message: userMsgDto,
    });

    const explicitInput = parsed.data.input;
    const hasExplicitInput = Boolean(explicitInput && Object.keys(explicitInput).length > 0);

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
          metadata: { status: 'running', applicationId: app.id },
        })
        .returning();

      await this.db
        .update(conversations)
        .set({
          updatedAt: new Date(),
          ...(conv.title === '新对话'
            ? { title: parsed.data.content.slice(0, 40) }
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
          parts: initialParts,
        },
      })
      .returning();

    this.emitConversationEvent(conversationId, {
      type: 'message.created',
      conversationId,
      message: toMessageDto(initialAssistant!),
    });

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

    const { executor, getStartedRun } = this.createToolExecutor(
      app.id,
      conversationId,
      capabilities,
      actor,
      attachmentContexts,
    );

    const controller = new AbortController();
    this.activeTurns.set(conversationId, controller);
    const parts: ConversationMessagePartDto[] = [{ kind: 'text', id: partId, text: '' }];
    let finalText = '';
    let resolvedSessionCode = conv.mainAgentSessionCode ?? null;
    let interactionRequired = false;

    try {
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
            .map((r) => ({ role: r.role as 'user' | 'assistant', content: r.content })),
          runDigests,
          tools: [...tools, READ_ATTACHMENT_TOOL],
          attachments: attachmentContexts,
          trigger: 'user_message',
        },
        executor,
        async (ev) => {
          if (ev.type === 'session') {
            resolvedSessionCode = ev.sessionCode;
          } else if (ev.type === 'text_delta') {
            finalText += ev.text;
            const textPart = parts[0];
            if (textPart && textPart.kind === 'text') {
              textPart.text += ev.text;
            }
            this.emitConversationEvent(conversationId, {
              type: 'message.delta',
              conversationId,
              messageId: assistantMsgId,
              partId,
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
            parts.push(tcPart);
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
            const tcPart: ConversationMessagePartDto = {
              kind: 'tool_call',
              callId: ev.callId,
              toolName: ev.toolName,
              status: 'completed',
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
    } finally {
      this.activeTurns.delete(conversationId);
    }

    const startedRun = getStartedRun();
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

    const [updatedAssistant] = await this.db
      .update(messages)
      .set({
        content: finalText,
        runId: startedRun?.runId ?? null,
        metadata: {
          status: startedRun ? 'running' : 'completed',
          applicationId: app.id,
          ...(interactionRequired ? { interactionRequired: true } : {}),
          parts,
        },
      })
      .where(eq(messages.id, assistantMsgId))
      .returning();

    await this.db
      .update(conversations)
      .set({
        updatedAt: new Date(),
        ...(conv.title === '新对话' ? { title: parsed.data.content.slice(0, 40) } : {}),
        ...(resolvedSessionCode && resolvedSessionCode !== conv.mainAgentSessionCode
          ? { mainAgentSessionCode: resolvedSessionCode }
          : {}),
      })
      .where(eq(conversations.id, conversationId));

    const assistantMsgDto = toMessageDto(updatedAssistant!);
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

      const { executor } = this.createToolExecutor(app.id, conversationId, capabilities);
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

        const completedParts: ConversationMessagePartDto[] = [
          {
            kind: 'text',
            id: partId,
            phase: 'conclusion',
            sourceRunId: payload.runId,
            text: finalText,
          },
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
          this.emitConversationEvent(conversationId, {
            type: 'message.completed',
            conversationId,
            message: toMessageDto(updated),
          });
        }
      } catch {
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

    const { executor } = this.createToolExecutor(app.id, conversationId, capabilities, actor);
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

    const parts: ConversationMessagePartDto[] = [
      { kind: 'text', id: partId, phase: 'conclusion', sourceRunId: runId, text: result.finalText },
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
    return { message: dto };
  }
}
