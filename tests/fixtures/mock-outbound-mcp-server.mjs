/**
 * 测试 Fixture：出库与审批业务系统 MCP Server（仅用于 E2E / 集成测试，不进入生产业务链路）。
 *
 * 该服务通过标准 MCP stdio 协议暴露工具，内部转发到 agent-test-service 的隔离模拟业务系统
 * （/mock-systems/*），用于验证 Native Agent 的真实 MCP 工具发现、授权、调用与副作用链路。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const runId = process.env.STUDIO_RUN_ID || 'default';
const testServiceUrl = (process.env.AGENT_TEST_SERVICE_URL || 'http://127.0.0.1:4100').replace(
  /\/+$/,
  '',
);
const workspaceDir = process.env.NATIVE_TOOLS_WORKSPACE || process.env.STUDIO_WORKSPACE_DIR || '';

const batchInputSchema = {
  type: 'object',
  properties: {
    batchId: { type: 'string', description: '出库批次号' },
  },
  required: ['batchId'],
  additionalProperties: false,
};

const tools = [
  {
    name: 'query_outbound_batch',
    description: '读取当前测试 Run 的出库批次及账务明细。不会访问真实客户系统。',
    inputSchema: batchInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: 'calculate_discrepancy',
    description: '读取当前测试 Run 的批次，计算出库及开票数量差异率，并核验 2% 测试规则。',
    inputSchema: batchInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: 'check_outbound_policy',
    description: '按企业风控规则核验当前批次差异率与异常 SKU 明细，返回风险等级与核验结论。',
    inputSchema: batchInputSchema,
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sync_outbound_batch',
    description: '触发隔离模拟出库台账的异常数据同步修正，并生成新版本台账。',
    inputSchema: batchInputSchema,
  },
  {
    name: 'submit_approval_order',
    description: '为核验通过的出库批次按幂等键提交审批单。',
    inputSchema: {
      type: 'object',
      properties: {
        batchId: { type: 'string', description: '出库批次号' },
        summary: { type: 'string', description: '审批摘要' },
      },
      required: ['batchId', 'summary'],
      additionalProperties: false,
    },
  },
  {
    name: 'generate_report',
    description: '生成当前测试任务的 Markdown 产物，只允许提供本次业务结论。',
    inputSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '业务结论摘要' },
      },
      required: ['summary'],
      additionalProperties: false,
    },
  },
];

async function requestJson(method, pathname, body) {
  const res = await fetch(`${testServiceUrl}${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`测试业务系统 ${method} ${pathname} 失败 HTTP ${res.status}: ${text}`);
  }
  return text ? JSON.parse(text) : {};
}

async function getBatch(batchId) {
  return requestJson(
    'GET',
    `/mock-systems/outbound/batches/${encodeURIComponent(batchId)}?runId=${encodeURIComponent(runId)}`,
  );
}

function calcDiscrepancy(batch) {
  const shippedQty = batch.items.reduce((n, item) => n + item.shippedQty, 0);
  const billedQty = batch.items.reduce((n, item) => n + item.billedQty, 0);
  const difference = batch.items.reduce(
    (n, item) => n + Math.abs(item.shippedQty - item.billedQty),
    0,
  );
  const discrepancyRate = shippedQty ? difference / shippedQty : 0;
  return {
    batchId: batch.batchId,
    dataRevision: batch.dataRevision,
    shippedQty,
    billedQty,
    discrepancyRate,
    passed: discrepancyRate <= 0.02,
    riskLevel: discrepancyRate <= 0.02 ? 'low' : 'high',
    abnormalItems: batch.items.filter((i) => i.shippedQty !== i.billedQty),
  };
}

async function callTool(name, args) {
  const batchId = typeof args?.batchId === 'string' ? args.batchId : '';
  switch (name) {
    case 'query_outbound_batch':
      if (!batchId) throw new Error('batchId 不能为空');
      return getBatch(batchId);
    case 'calculate_discrepancy':
    case 'check_outbound_policy': {
      if (!batchId) throw new Error('batchId 不能为空');
      return calcDiscrepancy(await getBatch(batchId));
    }
    case 'sync_outbound_batch':
      if (!batchId) throw new Error('batchId 不能为空');
      return requestJson(
        'POST',
        `/mock-systems/outbound/batches/${encodeURIComponent(batchId)}/sync`,
        { runId },
      );
    case 'submit_approval_order': {
      if (!batchId) throw new Error('batchId 不能为空');
      const batch = await getBatch(batchId);
      return requestJson('POST', '/mock-systems/approvals', {
        idempotencyKey: `${runId}:${batchId}:v${batch.dataRevision}`,
        batchId,
        runId,
        applicant: process.env.STUDIO_AGENT_ID || 'test-fixture-agent',
        dataRevision: batch.dataRevision,
        summary: String(args?.summary ?? ''),
      });
    }
    case 'generate_report': {
      const summary = String(args?.summary ?? '');
      const content = `# 测试出库核验报告\n\n${summary}\n`;
      if (workspaceDir) {
        const outputsDir = path.join(workspaceDir, 'outputs');
        await fs.mkdir(outputsDir, { recursive: true });
        await fs.writeFile(path.join(outputsDir, 'outbound-report.md'), content, 'utf8');
      }
      return {
        artifactName: 'outbound-report.md',
        sizeBytes: Buffer.byteLength(content, 'utf8'),
      };
    }
    default:
      throw new Error(`未知工具: ${name}`);
  }
}

const server = new Server(
  { name: 'test-fixture-outbound-business', version: '1.0.0' },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const result = await callTool(request.params.name, request.params.arguments ?? {});
  return {
    content: [{ type: 'text', text: JSON.stringify(result) }],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
