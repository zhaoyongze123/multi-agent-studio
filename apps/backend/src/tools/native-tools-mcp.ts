#!/usr/bin/env node
/**
 * Native Office/Web MCP Server（真实工具执行，不依赖任何 mock）。
 *
 * 由 Sandbox/Native Connector 以 stdio 方式启动：
 * - NATIVE_TOOLS_SCOPE=office | web | all 控制暴露的工具集（用于 Connector 级授权边界）
 * - NATIVE_TOOLS_WORKSPACE 指定本次会话/运行的隔离工作目录
 *
 * 工具全部基于成熟开源库执行真实读写与网络请求：
 * - parse_document: mammoth / pdfjs-dist / xlsx（复用 DocumentParserService）
 * - analyze_spreadsheet: xlsx 真实解析与统计
 * - create_report_document: docx + Markdown 真实生成文件
 * - create_chart: matplotlib 真实渲染 PNG
 * - fetch_url: 受 SSRF 保护的网页抓取
 * - search_web: Wikipedia 开放搜索 API
 */
import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { DocumentParserService } from '../modules/document-parser.service.js';

const execFileAsync = promisify(execFile);
const WORKSPACE = path.resolve(process.env.NATIVE_TOOLS_WORKSPACE || process.cwd());
const SCOPE = (process.env.NATIVE_TOOLS_SCOPE || 'all').toLowerCase();

fs.mkdirSync(path.join(WORKSPACE, 'outputs'), { recursive: true });

function resolveWorkspacePath(relPath: string): string {
  const trimmed = relPath.trim();
  if (!trimmed) throw new Error('path 不能为空');
  if (path.isAbsolute(trimmed)) throw new Error('只允许使用工作区相对路径');
  const resolved = path.resolve(WORKSPACE, trimmed);
  const rootWithSep = WORKSPACE.endsWith(path.sep) ? WORKSPACE : WORKSPACE + path.sep;
  if (resolved !== WORKSPACE && !resolved.startsWith(rootWithSep)) {
    throw new Error('路径越界：只允许访问当前工作区内的文件');
  }
  return resolved;
}

function ensureOutputsDir(): string {
  const dir = path.join(WORKSPACE, 'outputs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeOutputFilename(raw: string, defaultExt: string): string {
  const base = path.basename(raw.trim() || `report${defaultExt}`);
  const cleaned = base.replace(/[^\w.\-\u4e00-\u9fa5]+/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') return `report${defaultExt}`;
  return cleaned;
}

function textResult(payload: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function isPrivateIp(address: string): boolean {
  if (net.isIPv4(address)) {
    const parts = address.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const a = parts[0] ?? -1;
    const b = parts[1] ?? -1;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  if (net.isIPv6(address)) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.')
    );
  }
  return true;
}

async function resolveSafeExternalUrl(
  rawUrl: string,
): Promise<{ url: URL; addresses: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL 格式不合法');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http/https 协议');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL 不允许包含凭据');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('禁止访问本机或内网地址');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('禁止访问私有网络地址');
    return { url: parsed, addresses: [host] };
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (records.length === 0) throw new Error(`无法解析域名: ${host}`);
  if (records.some((record) => isPrivateIp(record.address))) {
    throw new Error('目标域名解析到私有网络地址，已拒绝访问');
  }
  return { url: parsed, addresses: records.map((record) => record.address) };
}

interface SafeHttpResponse {
  status: number;
  url: string;
  contentType: string;
  location: string | null;
  body: string;
}

/**
 * 发起公网 HTTP(S) 请求。
 * 优先使用系统 curl 以自动适配 HTTP(S)_PROXY 环境变量（Node 原生 fetch 不读取代理环境变量），
 * 并通过 --resolve 固定到已校验的公网 IP，保留 SSRF 防护；无 curl 时回退到 Node fetch。
 */
async function httpGetSafe(
  url: URL,
  addresses: string[],
  timeoutMs = 15_000,
): Promise<SafeHttpResponse> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  const ipv6 = net.isIPv6(host);
  const address = addresses.find((item) => (net.isIPv6(item) ? ipv6 : !ipv6)) ?? addresses[0];
  try {
    if (!address) throw new Error('缺少可用解析地址');
    const resolveTarget = net.isIPv6(address) ? `[${address}]` : address;
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-http-'));
    const headerFile = path.join(tempDir, 'headers.txt');
    try {
      const args = [
        '-sS',
        '--max-time',
        String(Math.max(1, Math.ceil(timeoutMs / 1000))),
        '--proto',
        '=http,https',
        '--resolve',
        `${host}:${port}:${resolveTarget}`,
        '-A',
        'MultiAgentStudio-NativeTools/1.0',
        '-H',
        'Accept: text/html,application/json,text/plain;q=0.9,*/*;q=0.5',
        '-D',
        headerFile,
        '-o',
        '-',
        '-w',
        '\n__NATIVE_META__%{http_code}|%{url_effective}\n',
        url.toString(),
      ];
      const result = await execFileAsync('curl', args, {
        encoding: 'utf8',
        maxBuffer: 4 * 1024 * 1024,
        timeout: timeoutMs + 2000,
      });
      const stdout = String(result.stdout ?? '');
      const metaMarker = '\n__NATIVE_META__';
      const metaIndex = stdout.lastIndexOf(metaMarker);
      const meta = metaIndex >= 0 ? stdout.slice(metaIndex + metaMarker.length).trim() : '';
      const body = metaIndex >= 0 ? stdout.slice(0, metaIndex) : stdout;
      const [statusRaw, effectiveUrl] = meta.split('|');
      const status = Number(statusRaw) || 0;
      // 代理 CONNECT 与最终响应可能产生多个 header 块，取最后一个 HTTP 响应块
      const headersText = fs.existsSync(headerFile) ? fs.readFileSync(headerFile, 'utf8') : '';
      const blocks = headersText
        .split(/\r?\n\r?\n/)
        .filter((block) => /^HTTP\//m.test(block));
      const headerBlock = blocks[blocks.length - 1] ?? '';
      let contentType = '';
      let location: string | null = null;
      for (const line of headerBlock.split(/\r?\n/)) {
        const match = line.match(/^([^:]+):\s*(.*)$/);
        if (!match) continue;
        const key = (match[1] ?? '').toLowerCase();
        if (key === 'content-type') contentType = match[2] ?? '';
        if (key === 'location') location = match[2] ?? null;
      }
      return {
        status,
        url: effectiveUrl || url.toString(),
        contentType,
        location,
        body,
      };
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    // 环境缺少 curl 时回退到 Node fetch（无代理环境变量支持）
    const res = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'MultiAgentStudio-NativeTools/1.0',
        Accept: 'text/html,application/json,text/plain;q=0.9,*/*;q=0.5',
      },
    });
    return {
      status: res.status,
      url: res.url || url.toString(),
      contentType: res.headers.get('content-type') ?? '',
      location: res.headers.get('location'),
      body: await res.text(),
    };
  }
}

function stripHtml(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (titleMatch?.[1] ?? '')
    .replace(/\s+/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  return { title, text };
}

async function fetchWithSafeRedirects(
  rawUrl: string,
  maxRedirects = 3,
): Promise<SafeHttpResponse> {
  let current = await resolveSafeExternalUrl(rawUrl);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await httpGetSafe(current.url, current.addresses);
    if (res.status >= 300 && res.status < 400) {
      if (!res.location) return res;
      current = await resolveSafeExternalUrl(new URL(res.location, current.url).toString());
      continue;
    }
    return res;
  }
  throw new Error('重定向次数超过限制');
}

function markdownToDocxParagraphs(markdown: string): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      paragraphs.push(new Paragraph({ text: '' }));
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = (heading[1] ?? '#').length;
      const text = (heading[2] ?? '').replace(/\*\*/g, '').trim();
      const headingLevel =
        level === 1
          ? HeadingLevel.HEADING_1
          : level === 2
            ? HeadingLevel.HEADING_2
            : level === 3
              ? HeadingLevel.HEADING_3
              : HeadingLevel.HEADING_4;
      paragraphs.push(new Paragraph({ text, heading: headingLevel }));
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet) {
      paragraphs.push(
        new Paragraph({
          text: (bullet[1] ?? '').replace(/\*\*/g, ''),
          bullet: { level: 0 },
        }),
      );
      continue;
    }
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (numbered) {
      paragraphs.push(
        new Paragraph({
          children: [new TextRun({ text: (numbered[1] ?? '').replace(/\*\*/g, ''), size: 22 })],
        }),
      );
      continue;
    }
    paragraphs.push(
      new Paragraph({
        children: [new TextRun({ text: line.replace(/\*\*/g, ''), size: 22 })],
      }),
    );
  }
  return paragraphs;
}

async function createChartPng(params: {
  filename: string;
  title: string;
  labels: string[];
  values: number[];
  chartType: 'bar' | 'line';
}): Promise<{ path: string; sizeBytes: number }> {
  const dir = ensureOutputsDir();
  const name = safeOutputFilename(params.filename, '.png');
  const outputName = name.toLowerCase().endsWith('.png') ? name : `${name}.png`;
  const outputPath = path.join(dir, outputName);
  const script = `
import json, os
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager
payload = json.loads(os.environ['CHART_PAYLOAD'])
candidates = ['PingFang SC', 'Heiti SC', 'Arial Unicode MS', 'Noto Sans CJK SC', 'DejaVu Sans']
available = {f.name for f in font_manager.fontManager.ttflist}
for c in candidates:
    if c in available:
        plt.rcParams['font.sans-serif'] = [c]
        break
plt.rcParams['axes.unicode_minus'] = False
fig, ax = plt.subplots(figsize=(8, 4.5), dpi=150)
if payload.get('chartType') == 'line':
    ax.plot(payload['labels'], payload['values'], marker='o', color='#2563eb')
else:
    ax.bar(payload['labels'], payload['values'], color='#3b82f6')
ax.set_title(payload['title'])
ax.grid(axis='y', alpha=0.25)
fig.tight_layout()
fig.savefig(payload['outputPath'])
`;
  await execFileAsync('python3', ['-c', script], {
    env: {
      ...process.env,
      CHART_PAYLOAD: JSON.stringify({ ...params, outputPath }),
    },
    timeout: 30_000,
  });
  const stat = fs.statSync(outputPath);
  return { path: `outputs/${outputName}`, sizeBytes: stat.size };
}

const server = new McpServer({ name: 'studio-native-tools', version: '1.0.0' });

const officeEnabled = SCOPE === 'all' || SCOPE === 'office';
const webEnabled = SCOPE === 'all' || SCOPE === 'web';

if (officeEnabled) {
  server.registerTool(
    'parse_document',
    {
      title: '解析文档',
      annotations: { readOnlyHint: true },
      description:
        '解析工作区内的 PDF / DOCX / XLSX / CSV / TXT / Markdown 文件，返回真实提取文本与表格摘要。path 为工作区相对路径（如 inputs/report.pdf）。',
      inputSchema: {
        path: z.string().describe('工作区相对路径'),
      },
    },
    async ({ path: relPath }) => {
      const absPath = resolveWorkspacePath(relPath);
      const buffer = fs.readFileSync(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const mimeType =
        ext === '.pdf'
          ? 'application/pdf'
          : ext === '.docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : ext === '.xlsx'
              ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
              : ext === '.csv'
                ? 'text/csv'
                : ext === '.md'
                  ? 'text/markdown'
                  : 'text/plain';
      const parsed = await new DocumentParserService().parseAttachment({
        filename: path.basename(absPath),
        mimeType,
        contentBase64: buffer.toString('base64'),
      });
      return textResult({
        filename: parsed.filename,
        mimeType: parsed.mimeType,
        parseStatus: parsed.parseStatus,
        pageCount: parsed.pageCount ?? null,
        truncated: parsed.truncated ?? false,
        content: parsed.content,
        tables: parsed.tables.slice(0, 5).map((t) => ({
          sheetName: t.sheetName,
          rowCount: t.rowCount,
          previewRows: t.rows.slice(0, 20),
        })),
        warnings: parsed.warnings,
      });
    },
  );

  server.registerTool(
    'analyze_spreadsheet',
    {
      title: '分析表格数据',
      annotations: { readOnlyHint: true },
      description:
        '真实读取工作区内的 XLSX / CSV 文件，计算每个工作表的行数、列名、数值列总和/均值/最小/最大与空值统计，返回结构化 JSON。',
      inputSchema: {
        path: z.string().describe('工作区相对路径，如 inputs/sales.xlsx'),
      },
    },
    async ({ path: relPath }) => {
      const absPath = resolveWorkspacePath(relPath);
      const workbook = XLSX.read(fs.readFileSync(absPath), { type: 'buffer' });
      const sheets = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) {
          return { sheetName, rowCount: 0, columnCount: 0, columns: [] };
        }
        const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          defval: null,
          raw: true,
        });
        const headerRow = (rows[0] ?? []).map((cell, idx) =>
          cell === null || cell === undefined || String(cell).trim() === ''
            ? `列${idx + 1}`
            : String(cell).trim(),
        );
        const dataRows = rows.slice(1).filter((row) =>
          row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''),
        );
        const columns = headerRow.map((name, idx) => {
          let numericCount = 0;
          let emptyCount = 0;
          let sum = 0;
          let min = Number.POSITIVE_INFINITY;
          let max = Number.NEGATIVE_INFINITY;
          const samples: unknown[] = [];
          for (const row of dataRows) {
            const cell = row[idx];
            if (cell === null || cell === undefined || String(cell).trim() === '') {
              emptyCount += 1;
              continue;
            }
            if (samples.length < 3) samples.push(cell);
            const num =
              typeof cell === 'number'
                ? cell
                : typeof cell === 'string' && cell.trim() !== '' && !Number.isNaN(Number(cell))
                  ? Number(cell)
                  : NaN;
            if (Number.isFinite(num)) {
              numericCount += 1;
              sum += num;
              min = Math.min(min, num);
              max = Math.max(max, num);
            }
          }
          return {
            name,
            nonEmptyCount: dataRows.length - emptyCount,
            emptyCount,
            numericCount,
            ...(numericCount > 0
              ? {
                  sum: Number(sum.toFixed(6)),
                  mean: Number((sum / numericCount).toFixed(6)),
                  min,
                  max,
                }
              : {}),
            samples,
          };
        });
        return {
          sheetName,
          rowCount: dataRows.length,
          columnCount: headerRow.length,
          columns,
        };
      });
      return textResult({
        file: relPath,
        sheetCount: sheets.length,
        sheets,
      });
    },
  );

  server.registerTool(
    'create_report_document',
    {
      title: '生成报告文档',
      description:
        '根据 Markdown 内容在 outputs/ 下生成真实 .md 与 .docx 报告文件，返回文件路径与大小。用于最终报告交付。',
      inputSchema: {
        filename: z.string().describe('输出文件名（不含路径），如 analysis-report'),
        title: z.string().describe('报告标题'),
        markdown: z.string().describe('报告正文 Markdown'),
      },
    },
    async ({ filename, title, markdown }) => {
      const dir = ensureOutputsDir();
      const base = safeOutputFilename(filename, '.md');
      const stem = base.replace(/\.(md|docx)$/i, '');
      const mdPath = path.join(dir, `${stem}.md`);
      const docxPath = path.join(dir, `${stem}.docx`);
      const fullMarkdown = markdown.trim().startsWith('#')
        ? markdown
        : `# ${title}\n\n${markdown}`;
      fs.writeFileSync(mdPath, fullMarkdown, 'utf8');
      const doc = new Document({
        sections: [
          {
            children: markdownToDocxParagraphs(fullMarkdown),
          },
        ],
      });
      const docxBuffer = await Packer.toBuffer(doc);
      fs.writeFileSync(docxPath, docxBuffer);
      return textResult({
        title,
        markdownPath: `outputs/${stem}.md`,
        docxPath: `outputs/${stem}.docx`,
        markdownBytes: Buffer.byteLength(fullMarkdown, 'utf8'),
        docxBytes: docxBuffer.length,
      });
    },
  );

  server.registerTool(
    'create_chart',
    {
      title: '生成数据图表',
      description:
        '使用 matplotlib 将标签与数值渲染为真实 PNG 图表并保存到 outputs/，返回文件路径。',
      inputSchema: {
        filename: z.string().describe('输出文件名（不含路径），如 sales-chart'),
        title: z.string().describe('图表标题'),
        labels: z.array(z.string()).min(1).describe('X 轴标签'),
        values: z.array(z.number()).min(1).describe('数值序列，与 labels 等长'),
        chartType: z.enum(['bar', 'line']).default('bar'),
      },
    },
    async ({ filename, title, labels, values, chartType }) => {
      if (labels.length !== values.length) {
        throw new Error('labels 与 values 长度必须一致');
      }
      const created = await createChartPng({ filename, title, labels, values, chartType });
      return textResult({ title, chartType, ...created });
    },
  );
}

if (webEnabled) {
  server.registerTool(
    'fetch_url',
    {
      title: '抓取网页正文',
      annotations: { readOnlyHint: true },
      description:
        '安全抓取外部 http/https 网页（禁止本机与私有网络地址），返回标题与纯文本摘要，用于资料研究。',
      inputSchema: {
        url: z.string().describe('要抓取的网页 URL'),
        maxChars: z.number().int().min(200).max(20000).default(6000),
      },
    },
    async ({ url, maxChars }) => {
      const res = await fetchWithSafeRedirects(url);
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`网页请求失败 HTTP ${res.status}`);
      }
      const contentType = res.contentType;
      const raw = res.body.slice(0, 400_000);
      if (contentType.includes('application/json')) {
        return textResult({
          url: res.url || url,
          contentType,
          text: raw.slice(0, maxChars),
        });
      }
      const { title, text } = stripHtml(raw);
      return textResult({
        url: res.url || url,
        title,
        truncated: text.length > maxChars,
        text: text.slice(0, maxChars),
      });
    },
  );

  server.registerTool(
    'search_web',
    {
      title: '检索公开资料',
      annotations: { readOnlyHint: true },
      description:
        '调用 Wikipedia 开放搜索 API 检索公开资料，返回标题、摘要与链接，用于深度研究场景的信息检索。',
      inputSchema: {
        query: z.string().describe('检索关键词'),
        limit: z.number().int().min(1).max(10).default(5),
        language: z.enum(['zh', 'en']).default('zh'),
      },
    },
    async ({ query, limit, language }) => {
      const endpoint = new URL(`https://${language}.wikipedia.org/w/api.php`);
      endpoint.searchParams.set('action', 'query');
      endpoint.searchParams.set('list', 'search');
      endpoint.searchParams.set('srsearch', query);
      endpoint.searchParams.set('format', 'json');
      endpoint.searchParams.set('utf8', '1');
      endpoint.searchParams.set('srlimit', String(limit));
      const res = await fetchWithSafeRedirects(endpoint.toString());
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`搜索请求失败 HTTP ${res.status}`);
      }
      const data = JSON.parse(res.body) as {
        query?: { search?: Array<{ title: string; snippet?: string; pageid: number }> };
      };
      const results = (data.query?.search ?? []).map((item) => ({
        title: item.title,
        snippet: (item.snippet ?? '').replace(/<[^>]+>/g, '').trim(),
        url: `https://${language}.wikipedia.org/?curid=${item.pageid}`,
      }));
      return textResult({ query, language, results });
    },
  );
}

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[native-tools-mcp] fatal:', err);
  process.exit(1);
});
