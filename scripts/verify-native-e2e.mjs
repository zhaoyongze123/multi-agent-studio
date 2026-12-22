/**
 * Native 能力与内置应用端到端验收脚本（真实模型 + 真实 MCP 工具 + 真实输入 + 真实产物）。
 *
 * 前置条件：
 * - 本地服务已启动（pnpm env:restart）且已安装系统内置资产（pnpm bootstrap:native）
 * - 环境变量 DEEPSEEK_API_KEY 已配置
 *
 * 使用：pnpm verify:native [--only=data|doc|research]
 * 产物与验收摘要写入 .runtime/native-acceptance/（不提交 Git）。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const API_BASE = (process.env.STUDIO_API_BASE || 'http://127.0.0.1:3100').replace(/\/+$/, '');
const ADMIN_HEADERS = { 'Content-Type': 'application/json', 'x-dev-role': 'admin' };
const WORK_DIR = path.join(ROOT, '.runtime', 'native-acceptance');
const INPUT_DIR = path.join(WORK_DIR, 'inputs');
const ARTIFACT_DIR = path.join(WORK_DIR, 'artifacts');
const requireBackend = createRequire(path.join(ROOT, 'apps/backend/package.json'));
const XLSX = requireBackend('xlsx');
const DOCX = requireBackend('docx');

async function api(method, pathname, body) {
  const res = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: ADMIN_HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`${method} ${pathname} 失败 HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  return data;
}

async function createSampleXlsx() {
  const rows = [
    { 区域: '华东', 产品线: '智能硬件', 月份: '2026-01', 销售额: 128000, 销量: 320, 成本: 86000 },
    { 区域: '华东', 产品线: '智能硬件', 月份: '2026-02', 销售额: 142000, 销量: 355, 成本: 94000 },
    { 区域: '华东', 产品线: '软件订阅', 月份: '2026-01', 销售额: 96000, 销量: 120, 成本: 32000 },
    { 区域: '华东', 产品线: '软件订阅', 月份: '2026-02', 销售额: 104000, 销量: 132, 成本: 35000 },
    { 区域: '华北', 产品线: '智能硬件', 月份: '2026-01', 销售额: 88000, 销量: 220, 成本: 62000 },
    { 区域: '华北', 产品线: '智能硬件', 月份: '2026-02', 销售额: 81000, 销量: 205, 成本: 59000 },
    { 区域: '华北', 产品线: '软件订阅', 月份: '2026-01', 销售额: 62000, 销量: 80, 成本: 21000 },
    { 区域: '华北', 产品线: '软件订阅', 月份: '2026-02', 销售额: 68000, 销量: 88, 成本: 23000 },
    { 区域: '华南', 产品线: '智能硬件', 月份: '2026-01', 销售额: 115000, 销量: 290, 成本: 79000 },
    { 区域: '华南', 产品线: '智能硬件', 月份: '2026-02', 销售额: 121000, 销量: 305, 成本: 82000 },
    { 区域: '华南', 产品线: '软件订阅', 月份: '2026-01', 销售额: 73000, 销量: 92, 成本: 24000 },
    { 区域: '华南', 产品线: '软件订阅', 月份: '2026-02', 销售额: 79000, 销量: 99, 成本: 26000 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), '销售明细');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const filePath = path.join(INPUT_DIR, 'native-sample-sales.xlsx');
  await fs.writeFile(filePath, buffer);
  return filePath;
}

async function createSampleDocx() {
  const { Document, HeadingLevel, Packer, Paragraph, Table, TableRow, TableCell } = DOCX;
  const cell = (text) => new TableCell({ children: [new Paragraph(text)] });
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: '企业软件采购合同（示例）', heading: HeadingLevel.TITLE }),
          new Paragraph({ text: '第一条 合同标的', heading: HeadingLevel.HEADING_1 }),
          new Paragraph(
            '甲方向乙方采购企业数据分析平台软件许可 100 套，交付周期为合同签署后 30 个自然日内。',
          ),
          new Paragraph({ text: '第二条 价款与支付', heading: HeadingLevel.HEADING_1 }),
          new Paragraph(
            '合同总价款为人民币 680,000 元（含税）。签署后 10 个工作日内支付 30% 预付款，验收合格后支付 60%，质保期满支付 10%。',
          ),
          new Table({
            rows: [
              new TableRow({ children: [cell('阶段'), cell('比例'), cell('金额（元）')] }),
              new TableRow({ children: [cell('预付款'), cell('30%'), cell('204,000')] }),
              new TableRow({ children: [cell('验收款'), cell('60%'), cell('408,000')] }),
            ],
          }),
          new Paragraph({ text: '第三条 违约责任与风险', heading: HeadingLevel.HEADING_1 }),
          new Paragraph(
            '若乙方逾期交付超过 15 个自然日，甲方有权要求按合同总价每日 0.5% 支付违约金；累计超过合同总价 10% 时甲方有权解除合同。',
          ),
          new Paragraph(
            '质保期为验收合格后 12 个月，质保期内乙方需提供 7×24 小时故障响应，重大故障 4 小时内恢复。',
          ),
          new Paragraph({ text: '第四条 数据安全', heading: HeadingLevel.HEADING_1 }),
          new Paragraph(
            '乙方处理甲方业务数据须遵守数据安全要求，不得将数据传输至境外或用于合同外用途，合同终止后 30 日内须完成数据删除并出具证明。',
          ),
        ],
      },
    ],
  });
  const buffer = await Packer.toBuffer(doc);
  const filePath = path.join(INPUT_DIR, 'native-sample-contract.docx');
  await fs.writeFile(filePath, buffer);
  return filePath;
}

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === '.pdf') return 'application/pdf';
  return 'text/plain';
}

async function readAttachment(filePath) {
  const buffer = await fs.readFile(filePath);
  return {
    name: path.basename(filePath),
    mimeType: mimeFor(filePath),
    contentBase64: buffer.toString('base64'),
  };
}

async function runWorkflowCase(testCase) {
  const result = { id: testCase.id, workflowId: testCase.workflowId, ok: false, errors: [] };
  const attachment = testCase.inputFile ? await readAttachment(testCase.inputFile) : null;
  const start = await api('POST', `/api/workflows/${testCase.workflowId}/runs`, {
    input: { requirement: testCase.requirement, ...(attachment ? { attachments: [attachment] } : {}) },
  });
  result.runId = start.runId;
  const deadline = Date.now() + 360_000;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await api('GET', `/api/runs/${start.runId}/snapshot`);
    if (['completed', 'failed', 'cancelled', 'waiting_human'].includes(snapshot.run?.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  result.status = snapshot?.run?.status;
  if (result.status !== 'completed') {
    result.errors.push(`工作流未完成: status=${result.status} error=${snapshot?.run?.error}`);
    return result;
  }

  const eventsRes = await api('GET', `/api/runs/${start.runId}/events/history`);
  const toolNames = new Set(
    eventsRes.events
      .filter((event) => event.type === 'node.tool.started')
      .map((event) => event.payload?.toolName)
      .filter(Boolean),
  );
  result.tools = [...toolNames].sort();
  for (const requiredTool of testCase.requiredTools) {
    if (!toolNames.has(requiredTool)) {
      result.errors.push(`缺少真实工具调用: ${requiredTool}`);
    }
  }

  const nodeOutputs = Object.fromEntries(
    (snapshot.nodeExecutions ?? []).map((exec) => [exec.nodeId, exec.outputJson]),
  );
  result.nodeOutputs = nodeOutputs;
  for (const nodeId of testCase.requiredNodes) {
    const output = nodeOutputs[nodeId];
    if (!output || typeof output !== 'object' || Object.keys(output).length === 0) {
      result.errors.push(`节点 ${nodeId} 缺少真实输出`);
    }
  }

  const artifactsRes = await api('GET', `/api/runs/${start.runId}/artifacts?summary=true`);
  const artifacts = artifactsRes.artifacts ?? [];
  result.artifacts = artifacts.map((art) => ({
    id: art.id,
    nodeId: art.nodeId,
    name: art.name,
    mimeType: art.mimeType,
    sizeBytes: art.sizeBytes,
  }));
  const caseDir = path.join(ARTIFACT_DIR, testCase.id);
  await fs.mkdir(caseDir, { recursive: true });
  let textCorpus = '';
  for (const art of artifacts) {
    const res = await fetch(
      `${API_BASE}/api/runs/${start.runId}/artifacts/${encodeURIComponent(art.id)}/download`,
      { headers: { 'x-dev-role': 'admin' } },
    );
    if (!res.ok) {
      result.errors.push(`产物下载失败 ${art.name}: HTTP ${res.status}`);
      continue;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length !== art.sizeBytes) {
      result.errors.push(
        `产物字节数异常 ${art.name}: download=${buffer.length} expected=${art.sizeBytes}`,
      );
    }
    if (art.name.endsWith('.docx') && buffer.subarray(0, 2).toString('hex') !== '504b') {
      result.errors.push(`Word 产物不是有效 ZIP/DOCX: ${art.name}`);
    }
    if (art.name.endsWith('.png') && buffer.subarray(0, 4).toString('hex') !== '89504e47') {
      result.errors.push(`图表产物不是有效 PNG: ${art.name}`);
    }
    if (art.name.endsWith('.md')) {
      textCorpus += buffer.toString('utf8');
    }
    await fs.writeFile(path.join(caseDir, `${art.id}-${art.name}`), buffer);
  }
  const names = artifacts.map((art) => art.name);
  if (!names.some((name) => name.endsWith('.md'))) result.errors.push('缺少 Markdown 报告产物');
  if (!names.some((name) => name.endsWith('.docx'))) result.errors.push('缺少 Word 报告产物');
  if (testCase.requirePng && !names.some((name) => name.endsWith('.png'))) {
    result.errors.push('缺少 PNG 图表产物');
  }
  for (const expectedText of testCase.expectedReportPatterns) {
    if (!expectedText.regex.test(textCorpus)) {
      result.errors.push(`报告产物未包含真实数据/主题证据: ${expectedText.hint}`);
    }
  }
  result.ok = result.errors.length === 0;
  return result;
}

async function main() {
  const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice('--only='.length) : null;
  await fs.rm(WORK_DIR, { recursive: true, force: true });
  await fs.mkdir(INPUT_DIR, { recursive: true });
  await fs.mkdir(ARTIFACT_DIR, { recursive: true });

  const xlsxPath = await createSampleXlsx();
  const docxPath = await createSampleDocx();
  const cases = [
    {
      id: 'data',
      workflowId: 'wf_enterprise_data_analysis',
      requirement:
        '分析上传的各区域各产品线 2026 年 1-2 月销售数据：计算总销售额、毛利与毛利率、区域和产品线对比、异常发现，并生成带图表的正式分析报告。',
      inputFile: xlsxPath,
      requiredTools: ['list_directory', 'analyze_spreadsheet', 'create_report_document'],
      requiredNodes: ['nd_coordinator', 'nd_data_analyst', 'nd_report_writer'],
      requirePng: true,
      expectedReportPatterns: [
        { regex: /1,?157,?000/, hint: '总销售额 1,157,000 元' },
        { regex: /46\.15|46\.1|534,?000/, hint: '真实毛利/毛利率' },
      ],
    },
    {
      id: 'doc',
      workflowId: 'wf_smart_document_processing',
      requirement:
        '解析我上传的采购合同文档，提取章节结构、关键表格与风险要点（付款、违约、数据安全），并生成正式文档处理报告。',
      inputFile: docxPath,
      requiredTools: ['list_directory', 'parse_document', 'create_report_document'],
      requiredNodes: ['nd_coordinator', 'nd_document_analyst', 'nd_report_writer'],
      requirePng: true,
      expectedReportPatterns: [
        { regex: /680,?000/, hint: '合同总价 680,000 元' },
        { regex: /204,?000|408,?000|质保/, hint: '真实表格/条款内容' },
      ],
    },
    {
      id: 'research',
      workflowId: 'wf_deep_research',
      requirement:
        '调研人工智能 Agent（AI Agent）技术的发展现状、核心能力与趋势，并结合公开资料生成带来源与证据的研究报告。',
      inputFile: null,
      requiredTools: ['search_web', 'fetch_url', 'create_report_document'],
      requiredNodes: ['nd_coordinator', 'nd_research_analyst', 'nd_report_writer'],
      requirePng: false,
      expectedReportPatterns: [
        { regex: /AI\s*Agent|人工智能\s*Agent/i, hint: 'AI Agent 研究主题' },
        { regex: /wikipedia\.org|https?:\/\//i, hint: '真实网页来源链接' },
      ],
    },
  ].filter((item) => !only || item.id === only);

  const results = [];
  for (const testCase of cases) {
    process.stdout.write(`[verify:native] 运行 ${testCase.id} (${testCase.workflowId}) ... `);
    try {
      const result = await runWorkflowCase(testCase);
      results.push(result);
      console.log(result.ok ? `通过 runId=${result.runId}` : `失败 runId=${result.runId}`);
      if (!result.ok) {
        for (const error of result.errors) console.log(`  - ${error}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(`异常: ${message}`);
      results.push({ id: testCase.id, ok: false, errors: [message] });
    }
  }
  const summary = {
    apiBase: API_BASE,
    verifiedAt: new Date().toISOString(),
    allPassed: results.every((item) => item.ok),
    results,
  };
  await fs.writeFile(path.join(WORK_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log(
    `[verify:native] ${summary.allPassed ? '全部通过' : '存在失败项'}；摘要：${path.join(WORK_DIR, 'summary.json')}`,
  );
  if (!summary.allPassed) process.exit(1);
}

main().catch((error) => {
  console.error(`[verify:native] 执行失败：${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
