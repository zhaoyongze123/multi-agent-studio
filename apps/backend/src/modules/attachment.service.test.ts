import { describe, expect, it, vi } from 'vitest';
import type { StudioDb } from '../db/client.js';
import { AttachmentService, toOpenAiChatContentParts } from './attachment.service.js';
import { DocumentParserService, type ParsedAttachmentResult } from './document-parser.service.js';

interface MockAttachmentRow {
  id: string;
  conversationId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  contentText: string;
  contentBase64: string | null;
  parseStatus: string;
  parsedCacheJson: Record<string, unknown> | null;
  uploadedBy: string;
}

function createMockDb(initialRows: MockAttachmentRow[], opts?: { denyOnNonOwner?: boolean }) {
  const rows = new Map(initialRows.map((r) => [r.id, { ...r }]));
  let filterOutAll = false;

  const db = {
    select: () => ({
      from: () => ({
        where: () => {
          const all = filterOutAll ? [] : [...rows.values()];
          filterOutAll = false;
          const result = Object.assign(Promise.resolve(all), {
            limit: (n: number) => Promise.resolve(all.slice(0, n)),
          });
          return result;
        },
      }),
    }),
    update: () => ({
      set: (patch: Partial<MockAttachmentRow>) => ({
        where: () => {
          const first = [...rows.values()][0];
          if (first) {
            Object.assign(first, patch);
          }
          return Promise.resolve();
        },
      }),
    }),
    __setFilterOutAll: (val: boolean) => {
      filterOutAll = val;
    },
  } as unknown as StudioDb & { __setFilterOutAll: (v: boolean) => void };

  void opts;
  return { db, rows };
}

describe('AttachmentService', () => {
  it('deduplicates concurrent parses of the same attachment so DocumentParserService runs once', async () => {
    const { db, rows } = createMockDb([
      {
        id: 'att_1',
        conversationId: 'conv_1',
        name: 'spec.md',
        mimeType: 'text/markdown',
        sizeBytes: 120,
        contentText: '# Spec\n\nConcurrent test content.',
        contentBase64: null,
        parseStatus: 'pending',
        parsedCacheJson: null,
        uploadedBy: 'user_1',
      },
    ]);

    const parser = new DocumentParserService();
    const parseSpy = vi.spyOn(parser, 'parseAttachment').mockImplementation(async (input) => {
      await new Promise((r) => setTimeout(r, 25));
      return {
        filename: input.filename,
        mimeType: input.mimeType,
        parseStatus: 'completed',
        modality: 'document',
        content: input.contentText ?? '',
        tables: [],
        warnings: [],
      } satisfies ParsedAttachmentResult;
    });

    const service = new AttachmentService(db, parser);

    const [resA, resB] = await Promise.all([
      service.parseOrGetCached({ attachmentId: 'att_1', conversationId: 'conv_1' }),
      service.parseOrGetCached({ attachmentId: 'att_1', conversationId: 'conv_1' }),
    ]);

    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect('error' in resA).toBe(false);
    expect('error' in resB).toBe(false);
    expect(rows.get('att_1')?.parseStatus).toBe('completed');
    expect(rows.get('att_1')?.parsedCacheJson?.parserVersion).toBe(AttachmentService.PARSER_VERSION);

    // Subsequent read hits persistent cache without calling parser again
    const resC = await service.parseOrGetCached({ attachmentId: 'att_1', conversationId: 'conv_1' });
    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect('error' in resC).toBe(false);
    if (!('error' in resC)) {
      expect(resC.cached).toBe(true);
      expect(resC.content).toContain('Concurrent test content');
    }
  });

  it('re-parses when cached parserVersion is stale', async () => {
    const { db } = createMockDb([
      {
        id: 'att_stale',
        conversationId: 'conv_1',
        name: 'old.txt',
        mimeType: 'text/plain',
        sizeBytes: 30,
        contentText: 'Updated text body',
        contentBase64: null,
        parseStatus: 'completed',
        parsedCacheJson: {
          parserVersion: 'v0',
          filename: 'old.txt',
          mimeType: 'text/plain',
          parseStatus: 'completed',
          modality: 'document',
          content: 'Stale cached body',
          tables: [],
          warnings: [],
        },
        uploadedBy: 'user_1',
      },
    ]);

    const parser = new DocumentParserService();
    const parseSpy = vi.spyOn(parser, 'parseAttachment');
    const service = new AttachmentService(db, parser);

    const res = await service.parseOrGetCached({ attachmentId: 'att_stale', conversationId: 'conv_1' });
    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect('error' in res).toBe(false);
    if (!('error' in res)) {
      expect(res.cached).toBe(false);
      expect(res.content).toContain('Updated text body');
      expect(res.parserVersion).toBe(AttachmentService.PARSER_VERSION);
    }
  });

  it('preserves completed parseStatus and full cache during paginated reads', async () => {
    const { db, rows } = createMockDb([
      {
        id: 'att_paginated',
        conversationId: 'conv_1',
        name: 'doc.txt',
        mimeType: 'text/plain',
        sizeBytes: 40,
        contentText: 'Line 1\nLine 2',
        contentBase64: null,
        parseStatus: 'completed',
        parsedCacheJson: {
          parserVersion: AttachmentService.PARSER_VERSION,
          filename: 'doc.txt',
          mimeType: 'text/plain',
          parseStatus: 'completed',
          modality: 'document',
          content: 'Full cached content',
          tables: [],
          warnings: [],
        },
        uploadedBy: 'user_1',
      },
    ]);

    const service = new AttachmentService(db, new DocumentParserService());
    const paged = await service.parseOrGetCached({
      attachmentId: 'att_paginated',
      conversationId: 'conv_1',
      pageRange: { start: 1, end: 1 },
    });

    expect('error' in paged).toBe(false);
    expect(rows.get('att_paginated')?.parseStatus).toBe('completed');
    expect((rows.get('att_paginated')?.parsedCacheJson as { content?: string })?.content).toBe(
      'Full cached content',
    );
  });

  it('rejects unscoped access when neither conversationId nor actor is provided', async () => {
    const { db } = createMockDb([]);
    const service = new AttachmentService(db, new DocumentParserService());

    const parseRes = await service.parseOrGetCached({ attachmentId: 'att_1' });
    expect('error' in parseRes).toBe(true);

    const ctxRes = await service.buildModelContextForAttachments({ attachmentIds: ['att_1'] });
    expect(ctxRes.contentParts).toHaveLength(0);
    expect(ctxRes.warnings.length).toBeGreaterThan(0);
  });

  it('builds SDK-neutral input_image/input_text parts and converts cleanly at OpenAI boundary', async () => {
    const { db } = createMockDb([
      {
        id: 'att_img',
        conversationId: 'conv_1',
        name: 'diagram.png',
        mimeType: 'image/png',
        sizeBytes: 64,
        contentText: '',
        contentBase64: 'iVBORw0KGgo=',
        parseStatus: 'pending',
        parsedCacheJson: null,
        uploadedBy: 'user_1',
      },
    ]);

    const service = new AttachmentService(db, new DocumentParserService());

    const visionCtx = await service.buildModelContextForAttachments({
      attachmentIds: ['att_img'],
      conversationId: 'conv_1',
      capabilities: { vision: true },
      enableVision: true,
    });
    expect(visionCtx.warnings).toHaveLength(0);
    expect(visionCtx.contentParts.some((p) => p.type === 'input_image')).toBe(true);

    const openAiParts = toOpenAiChatContentParts(visionCtx.contentParts);
    expect(openAiParts.some((p) => p.type === 'image_url')).toBe(true);

    const textOnlyCtx = await service.buildModelContextForAttachments({
      attachmentIds: ['att_img'],
      conversationId: 'conv_1',
      capabilities: { vision: false },
      enableVision: true,
    });
    expect(textOnlyCtx.contentParts.some((p) => p.type === 'input_image')).toBe(false);
    expect(textOnlyCtx.warnings).toHaveLength(1);
    expect(textOnlyCtx.warnings[0]).toContain('diagram.png');
  });
});
