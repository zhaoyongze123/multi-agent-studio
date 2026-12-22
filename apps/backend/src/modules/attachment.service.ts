import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ModelCapabilitiesDto } from '@studio/contracts';
import { and, eq, inArray, type SQL } from 'drizzle-orm';
import type { StudioDb } from '../db/client.js';
import { attachments } from '../db/schema.js';
import {
  DocumentParserService,
  type ParsedAttachmentResult,
} from './document-parser.service.js';
import { STUDIO_DB } from './studio.tokens.js';

export interface AttachmentActorScope {
  userId: string;
  role: string;
}

export interface AttachmentParseOutput extends ParsedAttachmentResult {
  attachmentId: string;
  sizeBytes: number;
  cached: boolean;
  parserVersion: string;
  parsedAt: string;
}

interface CachedAttachmentPayload extends ParsedAttachmentResult {
  sizeBytes?: number;
  parserVersion?: string;
  parsedAt?: string;
}

/**
 * 与 @openai/agents-core v0.23.2 UserContent 对齐的中立内容分片，
 * 避免在公共附件服务层绑定 OpenAI Chat Completions 私有请求格式。
 */
export type AttachmentUserContentPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image: string; detail?: 'auto' | 'low' | 'high' };

export type OpenAiChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'low' | 'high' } };

export function toOpenAiChatContentParts(
  parts: AttachmentUserContentPart[],
): OpenAiChatContentPart[] {
  return parts.map((part) =>
    part.type === 'input_image'
      ? {
          type: 'image_url',
          image_url: { url: part.image, ...(part.detail ? { detail: part.detail } : {}) },
        }
      : { type: 'text', text: part.text },
  );
}

export interface BuiltAttachmentContext {
  contentParts: AttachmentUserContentPart[];
  warnings: string[];
  usedCacheCount: number;
  parsedCount: number;
}

@Injectable()
export class AttachmentService {
  static readonly PARSER_VERSION = 'v2';
  private readonly inFlightParses = new Map<string, Promise<AttachmentParseOutput>>();

  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    @Optional() private readonly documentParser: DocumentParserService = new DocumentParserService(),
  ) {}

  private buildAuthorizationFilter(params: {
    conversationId?: string;
    actor?: AttachmentActorScope;
  }): SQL | null {
    if (params.conversationId) {
      return eq(attachments.conversationId, params.conversationId);
    }
    if (!params.actor) {
      return null;
    }
    if (params.actor.role === 'admin') {
      return undefined as unknown as SQL;
    }
    return eq(attachments.uploadedBy, params.actor.userId);
  }

  async parseOrGetCached(params: {
    attachmentId: string;
    conversationId?: string;
    actor?: AttachmentActorScope;
    pageRange?: { start?: number; end?: number };
    forceReparse?: boolean;
  }): Promise<AttachmentParseOutput | { error: string }> {
    if (!params.conversationId && !params.actor) {
      return { error: 'Attachment access requires conversationId or actor scope' };
    }

    const scopeConditions: SQL[] = [eq(attachments.id, params.attachmentId)];
    if (params.conversationId) {
      scopeConditions.push(eq(attachments.conversationId, params.conversationId));
    } else if (params.actor && params.actor.role !== 'admin') {
      scopeConditions.push(eq(attachments.uploadedBy, params.actor.userId));
    }

    const [row] = await this.db
      .select()
      .from(attachments)
      .where(and(...scopeConditions))
      .limit(1);

    if (!row) {
      return {
        error: params.conversationId
          ? 'Attachment not found or access denied for this conversation'
          : 'Attachment not found or access denied',
      };
    }

    const hasPageRange = Boolean(
      params.pageRange && (params.pageRange.start !== undefined || params.pageRange.end !== undefined),
    );

    if (!params.forceReparse && !hasPageRange && row.parseStatus === 'completed' && row.parsedCacheJson) {
      const cached = this.readCachedPayload(row.parsedCacheJson);
      if (cached && cached.parserVersion === AttachmentService.PARSER_VERSION) {
        return {
          filename: cached.filename ?? row.name,
          mimeType: cached.mimeType ?? row.mimeType,
          sizeBytes: cached.sizeBytes ?? row.sizeBytes,
          parseStatus: cached.parseStatus ?? 'completed',
          modality: cached.modality ?? (row.mimeType.startsWith('image/') ? 'image' : 'document'),
          pageCount: cached.pageCount,
          parsedPageRange: cached.parsedPageRange,
          truncated: cached.truncated,
          content: cached.content ?? '',
          tables: Array.isArray(cached.tables) ? cached.tables : [],
          warnings: Array.isArray(cached.warnings) ? cached.warnings : [],
          attachmentId: row.id,
          cached: true,
          parserVersion: AttachmentService.PARSER_VERSION,
          parsedAt: cached.parsedAt ?? new Date().toISOString(),
        };
      }
    }

    // 分页按需读取不覆盖完整解析状态，也不将其写入默认完整缓存
    if (hasPageRange) {
      try {
        const parsed = await this.documentParser.parseAttachment({
          filename: row.name,
          mimeType: row.mimeType,
          contentText: row.contentText ?? undefined,
          contentBase64: row.contentBase64 ?? undefined,
          pageRange: params.pageRange,
        });
        return {
          ...parsed,
          attachmentId: row.id,
          sizeBytes: row.sizeBytes,
          cached: false,
          parserVersion: AttachmentService.PARSER_VERSION,
          parsedAt: new Date().toISOString(),
        };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : 'Attachment parsing failed',
        };
      }
    }

    const inflightKey = `${row.id}:${params.forceReparse ? '1' : '0'}`;
    const existingInFlight = this.inFlightParses.get(inflightKey);
    if (existingInFlight) {
      return existingInFlight;
    }

    const runPromise = (async (): Promise<AttachmentParseOutput> => {
      try {
        await this.db
          .update(attachments)
          .set({ parseStatus: 'parsing' })
          .where(eq(attachments.id, row.id));

        const parsed = await this.documentParser.parseAttachment({
          filename: row.name,
          mimeType: row.mimeType,
          contentText: row.contentText ?? undefined,
          contentBase64: row.contentBase64 ?? undefined,
        });

        const parsedAt = new Date().toISOString();
        const cachePayload: CachedAttachmentPayload = {
          ...parsed,
          sizeBytes: row.sizeBytes,
          parserVersion: AttachmentService.PARSER_VERSION,
          parsedAt,
        };

        await this.db
          .update(attachments)
          .set({
            parseStatus: parsed.parseStatus,
            parsedCacheJson: cachePayload as unknown as Record<string, unknown>,
          })
          .where(eq(attachments.id, row.id));

        return {
          ...parsed,
          attachmentId: row.id,
          sizeBytes: row.sizeBytes,
          cached: false,
          parserVersion: AttachmentService.PARSER_VERSION,
          parsedAt,
        };
      } catch (err) {
        await this.db
          .update(attachments)
          .set({ parseStatus: 'failed' })
          .where(eq(attachments.id, row.id))
          .catch(() => {});
        throw err;
      } finally {
        this.inFlightParses.delete(inflightKey);
      }
    })();

    this.inFlightParses.set(inflightKey, runPromise);
    try {
      return await runPromise;
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : 'Attachment parsing failed',
      };
    }
  }

  async buildModelContextForAttachments(params: {
    attachmentIds: string[];
    conversationId?: string;
    actor?: AttachmentActorScope;
    capabilities?: Pick<ModelCapabilitiesDto, 'vision'>;
    enableVision?: boolean;
    maxTextCharsPerFile?: number;
  }): Promise<BuiltAttachmentContext> {
    const uniqueIds = [...new Set(params.attachmentIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return { contentParts: [], warnings: [], usedCacheCount: 0, parsedCount: 0 };
    }

    if (!params.conversationId && !params.actor) {
      return {
        contentParts: [],
        warnings: ['附件访问缺少会话或用户授权上下文，已拒绝读取。'],
        usedCacheCount: 0,
        parsedCount: 0,
      };
    }

    const scopeConditions: SQL[] = [inArray(attachments.id, uniqueIds)];
    if (params.conversationId) {
      scopeConditions.push(eq(attachments.conversationId, params.conversationId));
    } else if (params.actor && params.actor.role !== 'admin') {
      scopeConditions.push(eq(attachments.uploadedBy, params.actor.userId));
    }

    const rows = await this.db
      .select()
      .from(attachments)
      .where(and(...scopeConditions));
    const rowById = new Map(rows.map((r) => [r.id, r]));

    const contentParts: AttachmentUserContentPart[] = [];
    const warnings: string[] = [];
    let usedCacheCount = 0;
    let parsedCount = 0;
    const maxChars = params.maxTextCharsPerFile ?? 12000;

    for (const id of uniqueIds) {
      const row = rowById.get(id);
      if (!row) {
        warnings.push(`附件 ${id} 不存在或无权访问。`);
        continue;
      }

      if (row.mimeType.startsWith('image/')) {
        const visionAllowed = Boolean(params.capabilities?.vision) && params.enableVision !== false;
        if (visionAllowed && row.contentBase64) {
          contentParts.push({
            type: 'input_text',
            text: `[图片附件] ${row.name} (${row.mimeType})`,
          });
          contentParts.push({
            type: 'input_image',
            image: `data:${row.mimeType};base64,${row.contentBase64}`,
          });
        } else {
          const msg = `图片附件「${row.name}」无法以视觉方式输入：当前模型不支持多模态视觉或已禁用视觉能力。`;
          warnings.push(msg);
          contentParts.push({
            type: 'input_text',
            text: `[图片附件降级] ${msg}`,
          });
        }
        continue;
      }

      const parsed = await this.parseOrGetCached({
        attachmentId: row.id,
        conversationId: params.conversationId,
        actor: params.actor,
      });

      if ('error' in parsed) {
        warnings.push(`附件「${row.name}」解析失败：${parsed.error}`);
        continue;
      }

      if (parsed.cached) {
        usedCacheCount += 1;
      } else {
        parsedCount += 1;
      }

      if (parsed.warnings.length > 0) {
        warnings.push(...parsed.warnings);
      }

      const headerParts = [
        `[文档附件] ${parsed.filename} (${parsed.mimeType})`,
        parsed.pageCount ? `页数: ${parsed.pageCount}` : null,
        parsed.truncated ? '内容状态: 部分截断' : null,
        `状态: ${parsed.parseStatus}`,
      ].filter(Boolean);

      const textBody = parsed.content.slice(0, maxChars);
      const truncatedNote =
        parsed.content.length > maxChars
          ? `\n...(正文已截断，总计 ${parsed.content.length} 字符，仅展示前 ${maxChars} 字符)`
          : '';

      const tableNote =
        parsed.tables.length > 0
          ? `\n[结构化表格] 共 ${parsed.tables.length} 个工作表：${parsed.tables
              .slice(0, 3)
              .map((t) => `${t.sheetName}(${t.rowCount}行)`)
              .join('、')}`
          : '';

      contentParts.push({
        type: 'input_text',
        text: `${headerParts.join(' | ')}\n${textBody}${truncatedNote}${tableNote}`,
      });
    }

    return {
      contentParts,
      warnings,
      usedCacheCount,
      parsedCount,
    };
  }

  private readCachedPayload(raw: unknown): CachedAttachmentPayload | null {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as CachedAttachmentPayload;
      } catch {
        return null;
      }
    }
    if (typeof raw === 'object') {
      return raw as CachedAttachmentPayload;
    }
    return null;
  }
}
