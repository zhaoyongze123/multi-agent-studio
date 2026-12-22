import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { DocumentParserService } from './document-parser.service.js';

describe('DocumentParserService', () => {
  const parser = new DocumentParserService();

  it('parses plain text and markdown attachments with pagination', async () => {
    const res = await parser.parseAttachment({
      filename: 'spec.md',
      mimeType: 'text/markdown',
      contentText: '# 标题\n\n这是需求说明正文。',
    });
    expect(res.parseStatus).toBe('completed');
    expect(res.modality).toBe('document');
    expect(res.content).toContain('这是需求说明正文');
  });

  it('parses xlsx workbooks into structured tables and csv preview', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['SKU', '实发', '开票'],
      ['SKU-A01', 100, 90],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, '差异表');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const res = await parser.parseAttachment({
      filename: 'report.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      contentBase64: buf.toString('base64'),
    });
    expect(res.parseStatus).toBe('completed');
    expect(res.tables.length).toBe(1);
    expect(res.tables[0]?.sheetName).toBe('差异表');
    expect(res.content).toContain('SKU-A01');
  });

  it('returns image modality for png attachments', async () => {
    const res = await parser.parseAttachment({
      filename: 'shot.png',
      mimeType: 'image/png',
      contentBase64: 'iVBORw0KGgo=',
    });
    expect(res.parseStatus).toBe('completed');
    expect(res.modality).toBe('image');
  });
});
