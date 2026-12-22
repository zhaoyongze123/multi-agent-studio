import http from 'node:http';
import { MCPServerStreamableHttp, RunContext } from '@openai/agents-core';
import { describe, expect, it } from 'vitest';
import { NativeCapabilityAssembler } from './capability-assembler.js';

function startMockMcpHttpServer(): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.method !== 'POST') {
        res.writeHead(405);
        res.end();
        return;
      }

      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          id?: string | number | null;
          method?: string;
          params?: { name?: string; arguments?: Record<string, unknown> };
        };

        if (body.method === 'notifications/initialized' || body.id === undefined) {
          res.writeHead(202);
          res.end();
          return;
        }

        let result: unknown = {};
        if (body.method === 'initialize') {
          result = {
            protocolVersion: '2025-03-26',
            capabilities: { tools: {} },
            serverInfo: { name: 'mock-mcp-server', version: '1.0.0' },
          };
        } else if (body.method === 'tools/list') {
          result = {
            tools: [
              {
                name: 'get_order_total',
                description: 'Fetch order total amount by orderId',
                inputSchema: {
                  type: 'object',
                  properties: { orderId: { type: 'string' } },
                  required: ['orderId'],
                },
              },
            ],
          };
        } else if (body.method === 'tools/call') {
          const orderId = String(body.params?.arguments?.orderId ?? '');
          result = {
            content: [
              {
                type: 'text',
                text: JSON.stringify({ orderId, total: 1280 }),
              },
            ],
          };
        }

        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Mcp-Session-Id': 'mock-mcp-sess-1',
        });
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result,
          }),
        );
      });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        throw new Error('Failed to bind mock MCP HTTP server');
      }
      resolve({
        url: `http://127.0.0.1:${addr.port}/mcp`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
          }),
      });
    });
  });
}

describe('Real SDK MCPServerStreamableHttp Integration', () => {
  it('connects, discovers tools, executes tools/call, and closes cleanly', async () => {
    const mockServer = await startMockMcpHttpServer();
    const assembler = new NativeCapabilityAssembler();
    const mcpServer = new MCPServerStreamableHttp({
      url: mockServer.url,
      name: 'mock-orders-mcp',
    });

    try {
      await assembler.withConnectedMcpServers([mcpServer], async ([connected]) => {
        const tools = await connected!.listTools();
        expect(tools.map((t) => t.name)).toEqual(['get_order_total']);

        const callResult = await connected!.callTool('get_order_total', {
          orderId: 'ORD-2026',
        });
        expect(JSON.stringify(callResult)).toContain('1280');

        const ctx = new RunContext();
        expect(ctx).toBeDefined();
      });
    } finally {
      await mockServer.close();
    }
  });
});
