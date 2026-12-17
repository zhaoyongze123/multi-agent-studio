import crypto from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, desc, eq } from 'drizzle-orm';
import {
  CreateConversationRequestSchema,
  SendMessageRequestSchema,
  type ConversationDto,
  type MessageDto,
} from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import { conversations, messages } from '../db/schema.js';
import { ApplicationsService } from './applications.service.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';

function toConversationDto(row: typeof conversations.$inferSelect): ConversationDto {
  return {
    id: row.id,
    applicationId: row.applicationId,
    title: row.title,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMessageDto(row: typeof messages.$inferSelect): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as MessageDto['role'],
    content: row.content,
    runId: row.runId ?? null,
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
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
      .orderBy(desc(conversations.updatedAt));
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
        createdBy,
      })
      .returning();

    return toConversationDto(inserted!);
  }

  async getWithMessages(conversationId: string): Promise<{
    conversation: ConversationDto;
    messages: MessageDto[];
  }> {
    const [conv] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      throw new NotFoundException(`Conversation ${conversationId} not found`);
    }

    const msgRows = await this.db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt));

    return {
      conversation: toConversationDto(conv),
      messages: msgRows.map(toMessageDto),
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
        ...(parsed.data.input ?? {}),
      },
      triggerSource: 'portal',
      applicationId: app.id,
      conversationId,
    });

    const [assistantMessage] = await this.db
      .insert(messages)
      .values({
        id: assistantMsgId,
        conversationId,
        role: 'assistant',
        content: '',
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
      userMessage: toMessageDto(userMessage!),
      assistantMessage: toMessageDto(assistantMessage!),
      run,
    };
  }
}
