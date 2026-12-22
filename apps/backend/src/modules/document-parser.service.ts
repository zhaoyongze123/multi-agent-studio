import { Injectable } from '@nestjs/common';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

export interface DocumentPageRange {
  start?: number;
  end?: number;
}

export interface ParsedTableSheet {
  sheetName: string;
  rowCount: number;
  rows: unknown[][];
}

export interface ParsedAttachmentResult {
  filename: string;
  mimeType: string;
  parseStatus: 'completed' | 'unsupported' | 'failed';
  modality: 'document' | 'image';
  pageCount?: number;
  parsedPageRange?: { start: number; end: number };
  truncated?: boolean;
  content: string;
  tables: ParsedTableSheet[];
  warnings: string[];
}

const MAX_RETURNED_CHARS = 12000;

@Injectable()
export class DocumentParserService {
  async parseAttachment(params: {
    filename: string;
    mimeType: string;
    contentText?: string | null;
    contentBase64?: string | null;
    pageRange?: DocumentPageRange;
  }): Promise<ParsedAttachmentResult> {
    const { filename, mimeType, contentText, contentBase64, pageRange } = params;
    const lower = filename.toLowerCase();
    const mime = (mimeType || 'application/octet-stream').toLowerCase();

    if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(lower)) {
      return {
        filename,
        mimeType,
        parseStatus: 'completed',
        modality: 'image',
        content: '',
        tables: [],
        warnings: [],
      };
    }

    const buffer = contentBase64 ? Buffer.from(contentBase64, 'base64') : null;

    if (lower.endsWith('.pdf') || mime === 'application/pdf') {
      if (!buffer || buffer.length === 0) {
        return {
          filename,
          mimeType,
          parseStatus: 'failed',
          modality: 'document',
          content: '',
          tables: [],
          warnings: ['缺少 PDF 二进制内容，无法解析。'],
        };
      }
      return this.parsePdf(filename, mimeType, buffer, pageRange);
    }

    if (
      lower.endsWith('.docx') ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      if (!buffer || buffer.length === 0) {
        return {
          filename,
          mimeType,
          parseStatus: 'failed',
          modality: 'document',
          content: '',
          tables: [],
          warnings: ['缺少 Word (.docx) 二进制内容，无法解析。'],
        };
      }
      try {
        const res = await mammoth.extractRawText({ buffer });
        const text = (res.value ?? '').trim();
        const warnings = res.messages.map((m) => m.message);
        const sliced = this.sliceTextByChars(text, pageRange);
        return {
          filename,
          mimeType,
          parseStatus: 'completed',
          modality: 'document',
          content: sliced,
          tables: [],
          warnings,
        };
      } catch (err) {
        return {
          filename,
          mimeType,
          parseStatus: 'failed',
          modality: 'document',
          content: '',
          tables: [],
          warnings: [`Word 解析失败: ${err instanceof Error ? err.message : String(err)}`],
        };
      }
    }

    if (
      /\.(xlsx|xls|csv)$/i.test(lower) ||
      mime.includes('spreadsheet') ||
      mime.includes('excel') ||
      mime.includes('csv')
    ) {
      try {
        const workbook = buffer
          ? XLSX.read(buffer, { type: 'buffer' })
          : XLSX.read(contentText ?? '', { type: 'string' });
        const tables: ParsedTableSheet[] = [];
        const sections: string[] = [];
        for (const sheetName of workbook.SheetNames.slice(0, 8)) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;
          const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
          const previewRows = rows.slice(0, 100);
          tables.push({
            sheetName,
            rowCount: rows.length,
            rows: previewRows,
          });
          const csvPreview = XLSX.utils.sheet_to_csv(sheet).slice(0, 4000);
          sections.push(`### 工作表：${sheetName}（共 ${rows.length} 行）\n${csvPreview}`);
        }
        return {
          filename,
          mimeType,
          parseStatus: 'completed',
          modality: 'document',
          content: sections.join('\n\n').slice(0, MAX_RETURNED_CHARS),
          tables,
          warnings: [],
        };
      } catch (err) {
        return {
          filename,
          mimeType,
          parseStatus: 'failed',
          modality: 'document',
          content: '',
          tables: [],
          warnings: [`表格解析失败: ${err instanceof Error ? err.message : String(err)}`],
        };
      }
    }

    const rawText = contentText ?? (buffer ? buffer.toString('utf8') : '');
    if (
      rawText.length > 0 &&
      !rawText.startsWith('[二进制文件:')
    ) {
      return {
        filename,
        mimeType,
        parseStatus: 'completed',
        modality: 'document',
        content: this.sliceTextByChars(rawText, pageRange),
        tables: [],
        warnings: [],
      };
    }

    return {
      filename,
      mimeType,
      parseStatus: 'unsupported',
      modality: 'document',
      content: '',
      tables: [],
      warnings: [`暂不支持直接解析 ${mimeType} 格式文件。`],
    };
  }

  private async parsePdf(
    filename: string,
    mimeType: string,
    buffer: Buffer,
    pageRange?: DocumentPageRange,
  ): Promise<ParsedAttachmentResult> {
    try {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
      }).promise;
      const totalPages = doc.numPages;
      const startPage = Math.max(1, pageRange?.start ?? 1);
      const endPage = Math.min(totalPages, pageRange?.end ?? Math.min(totalPages, startPage + 9));
      const pagesText: string[] = [];
      for (let p = startPage; p <= endPage; p++) {
        const page = await doc.getPage(p);
        const textContent = await page.getTextContent();
        const line = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        pagesText.push(`[第 ${p} 页]\n${line}`);
      }
      const rawCombined = pagesText.join('\n\n');
      const isTruncated = endPage < totalPages || rawCombined.length > MAX_RETURNED_CHARS;
      const combined = rawCombined.slice(0, MAX_RETURNED_CHARS);
      const warnings: string[] = [];
      if (combined.replace(/\[第 \d+ 页\]\s*/g, '').trim().length === 0) {
        warnings.push('PDF 页面未提取到可选中文本，可能是扫描件或纯图片 PDF。');
      }
      if (isTruncated) {
        warnings.push(
          `当前仅解析第 ${startPage}-${endPage} 页（共 ${totalPages} 页，正文上限 ${MAX_RETURNED_CHARS} 字符），如需其余页面请通过 pageRange 分页读取。`,
        );
      }
      return {
        filename,
        mimeType,
        parseStatus: 'completed',
        modality: 'document',
        pageCount: totalPages,
        parsedPageRange: { start: startPage, end: endPage },
        truncated: isTruncated,
        content: combined,
        tables: [],
        warnings,
      };
    } catch (err) {
      return {
        filename,
        mimeType,
        parseStatus: 'failed',
        modality: 'document',
        content: '',
        tables: [],
        warnings: [`PDF 解析失败: ${err instanceof Error ? err.message : String(err)}`],
      };
    }
  }

  private sliceTextByChars(text: string, pageRange?: DocumentPageRange): string {
    if (!pageRange?.start && !pageRange?.end) {
      return text.slice(0, MAX_RETURNED_CHARS);
    }
    const pageSize = 3000;
    const startIdx = Math.max(0, ((pageRange.start ?? 1) - 1) * pageSize);
    const endIdx = pageRange.end
      ? Math.max(startIdx + pageSize, pageRange.end * pageSize)
      : startIdx + MAX_RETURNED_CHARS;
    return text.slice(startIdx, endIdx).slice(0, MAX_RETURNED_CHARS);
  }
}
