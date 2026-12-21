import crypto from 'node:crypto';
import {
  BadRequestException,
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
  type MessageDto,
} from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import { attachments, conversations, messages } from '../db/schema.js';
import { ApplicationsService } from './applications.service.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';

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
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly applicationsService: ApplicationsService,
    private readonly runsService: RunsService,
  ) {}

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
    return toMessageDto(updated!);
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

    const id = `att_${crypto.randomUUID().slice(0, 12)}`;
    const sizeBytes = Buffer.byteLength(parsed.data.contentText, 'utf8');
    const [inserted] = await this.db
      .insert(attachments)
      .values({
        id,
        conversationId,
        messageId: null,
        name: parsed.data.name,
        mimeType: parsed.data.mimeType,
        sizeBytes,
        contentText: parsed.data.contentText,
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

  async sendMessage(conversationId: string, rawBody: unknown) {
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

    const app = await this.applicationsService.getById(conv.applicationId);
    const userMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    const assistantMsgId = `msg_${crypto.randomUUID().slice(0, 12)}`;

    const attachmentIds = parsed.data.attachmentIds ?? [];
    let boundAttachments: AttachmentRefDto[] = [];
    let attachmentInputs: Array<{
      id: string;
      name: string;
      mimeType: string;
      contentText: string;
    }> = [];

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
        attachmentInputs = attRows.map((r) => ({
          id: r.id,
          name: r.name,
          mimeType: r.mimeType,
          contentText: r.contentText,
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

    const run = await this.runsService.startWorkflowRun({
      workflowId: app.workflowId,
      versionId: app.publishedVersionId ?? undefined,
      input: {
        requirement: parsed.data.content,
        ...(attachmentInputs.length > 0 ? { attachments: attachmentInputs } : {}),
        ...(parsed.data.input ?? {}),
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

    return {
      userMessage: toMessageDto(userMessage!, boundAttachments),
      assistantMessage: toMessageDto(assistantMessage!),
      run,
    };
  }
}
