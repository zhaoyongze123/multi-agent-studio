import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { MCPServerStdio, MCPServerStreamableHttp, type MCPServer } from '@openai/agents-core';
import {
  CreateSandboxConnectorSchema,
  UpdateSandboxConnectorSchema,
  type PlaygroundToolTraceDto,
  type SandboxConnectorDto,
  type SandboxToolDefinitionDto,
} from '@studio/agent-protocol';
import { eq } from 'drizzle-orm';
import type { StudioDb } from '../../../db/client.js';
import { agentRegistry, sandboxConnectors } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';

/**
 * Native MCP Connector 注册与执行中心。
 *
 * - System Connectors：由代码注册的真实 MCP Server（官方 filesystem、Office/Web 工具服务），只读、不可删除；
 * - User Connectors：用户通过管理接口注册的 MCP Server（stdio / streamable-http），配置存 DB，env/headers 仅保存 ${ENV} 引用；
 * - 所有工具清单均通过真实 MCP 握手 listTools() 发现，不维护第二套硬编码 Tool 定义；
 * - 执行时按 Agent 的 connectorIds + allowedToolNames 做 fail-closed 授权过滤。
 */
export interface StoredUserConnector {
  id: string;
  name: string;
  description: string;
  transport: 'stdio' | 'streamable-http';
  command?: string;
  args: string[];
  env: Record<string, string>;
  url?: string;
  headers: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

interface RuntimeConnectorSpec {
  id: string;
  name: string;
  description: string;
  transport: 'stdio' | 'streamable-http';
  authMode: string;
  source: 'system' | 'user';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}

interface SystemConnectorMeta {
  id: string;
  name: string;
  description: string;
  authMode: string;
  kind: 'filesystem' | 'office' | 'web';
}

const SYSTEM_CONNECTOR_METAS: readonly SystemConnectorMeta[] = [
  {
    id: 'conn_filesystem',
    name: '文件系统（官方 MCP Filesystem）',
    description:
      '基于官方 @modelcontextprotocol/server-filesystem 的真实文件读写、目录遍历与全文检索能力，仅限当前会话/运行的隔离工作区目录。',
    authMode: 'workspace-scoped',
    kind: 'filesystem',
  },
  {
    id: 'conn_office_tools',
    name: 'Office 文档与数据分析（MCP）',
    description:
      '真实文档解析（PDF/DOCX/XLSX/CSV）、表格统计分析、Markdown/Word 报告生成与 matplotlib 图表渲染。',
    authMode: 'workspace-scoped',
    kind: 'office',
  },
  {
    id: 'conn_web_research',
    name: '网页检索与抓取（MCP）',
    description:
      '真实网页抓取（带 SSRF 防护）与 Wikipedia 开放搜索 API 检索，用于资料研究与信息核验。',
    authMode: 'network-egress',
    kind: 'web',
  },
];

function baseProcessEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value;
  }
  return env;
}

function resolveFilesystemServerEntry(): string {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('@modelcontextprotocol/server-filesystem/package.json');
  return path.join(path.dirname(pkgPath), 'dist/index.js');
}

function resolveNativeToolsEntry(): string {
  const candidates = [
    fileURLToPath(new URL('../../../tools/native-tools-mcp.js', import.meta.url)),
    path.resolve(process.cwd(), 'apps/backend/dist/tools/native-tools-mcp.js'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error('native-tools-mcp 入口不存在，请先执行 pnpm --filter @studio/backend build');
  }
  return found;
}

function resolveEnvRefs(input: Record<string, string>): Record<string, string> {
  const resolved: Record<string, string> = {};
  for (const [key, raw] of Object.entries(input)) {
    resolved[key] = raw.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_match, varName: string) => {
      const value = process.env[varName];
      if (!value) {
        throw new Error(`连接器环境变量引用 ${varName} 未配置`);
      }
      return value;
    });
  }
  return resolved;
}

function buildContextEnv(context?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(context ?? {})) {
    if (value && /^[A-Z][A-Z0-9_]*$/.test(key)) out[key] = value;
  }
  return out;
}

function extractMcpResultText(result: unknown): string {
  const content = Array.isArray(result)
    ? result
    : result && typeof result === 'object' && 'content' in result
      ? (result as { content?: unknown }).content
      : result;
  if (Array.isArray(content)) {
    const parts = content
      .map((item) => {
        if (item && typeof item === 'object' && 'text' in item) {
          return String((item as { text?: unknown }).text ?? '');
        }
        if (item && typeof item === 'object' && 'data' in item) {
          return `[binary:${String((item as { mimeType?: unknown }).mimeType ?? 'application/octet-stream')}]`;
        }
        return typeof item === 'string' ? item : JSON.stringify(item);
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join('\n');
  }
  if (typeof content === 'string') return content;
  try {
    return JSON.stringify(result);
  } catch {
    return String(result);
  }
}

function mapMcpTool(connectorId: string, rawTool: unknown): SandboxToolDefinitionDto {
  const tool = (rawTool ?? {}) as {
    name?: string;
    description?: string;
    annotations?: {
      title?: string;
      readOnlyHint?: boolean;
      destructiveHint?: boolean;
    };
    inputSchema?: Record<string, unknown>;
  };
  const name = tool.name ?? 'unnamed_tool';
  const readOnly = tool.annotations?.readOnlyHint === true;
  const sideEffectLevel: SandboxToolDefinitionDto['sideEffectLevel'] = readOnly
    ? 'read'
    : /approval|submit|approve/i.test(name)
      ? 'approval'
      : 'write';
  return {
    name,
    connectorId,
    title: tool.annotations?.title || name,
    description: tool.description?.trim() || `MCP tool ${name}`,
    sideEffectLevel,
    inputSchema:
      tool.inputSchema && typeof tool.inputSchema === 'object'
        ? tool.inputSchema
        : { type: 'object', properties: {} },
  };
}

@Injectable()
export class NativeMcpConnectorRegistry {
  constructor(@Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb) {}

  resolveWorkspaceDir(namespace: string, id: string): string {
    const safeNamespace = namespace.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const root =
      process.env.NATIVE_WORKSPACE_DIR?.trim() ||
      path.resolve(process.cwd(), '.data/workspaces');
    const dir = path.join(root, safeNamespace, safeId);
    fs.mkdirSync(path.join(dir, 'inputs'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'outputs'), { recursive: true });
    return dir;
  }

  private resolveSystemSpec(meta: SystemConnectorMeta, workspaceDir: string): RuntimeConnectorSpec {
    if (meta.kind === 'filesystem') {
      return {
        id: meta.id,
        name: meta.name,
        description: meta.description,
        transport: 'stdio',
        authMode: meta.authMode,
        source: 'system',
        command: process.execPath,
        args: [resolveFilesystemServerEntry(), workspaceDir],
        env: {},
      };
    }
    return {
      id: meta.id,
      name: meta.name,
      description: meta.description,
      transport: 'stdio',
      authMode: meta.authMode,
      source: 'system',
      command: process.execPath,
      args: [resolveNativeToolsEntry()],
      env: {
        NATIVE_TOOLS_SCOPE: meta.kind === 'office' ? 'office' : 'web',
        NATIVE_TOOLS_WORKSPACE: workspaceDir,
      },
    };
  }

  private rowToSpec(row: typeof sandboxConnectors.$inferSelect): RuntimeConnectorSpec {
    const data = row.dataJson as unknown as StoredUserConnector;
    return {
      id: data.id,
      name: data.name,
      description: data.description,
      transport: data.transport,
      authMode: data.transport === 'stdio' ? 'mcp-stdio' : 'mcp-http',
      source: 'user',
      command: data.command,
      args: data.args ?? [],
      env: data.env ?? {},
      url: data.url,
      headers: data.headers ?? {},
    };
  }

  private buildServer(
    spec: RuntimeConnectorSpec,
    workspaceDir: string,
    allowedToolNames: readonly string[] | undefined,
    context: Record<string, string>,
    onToolTrace?: (trace: PlaygroundToolTraceDto) => void,
    onToolStart?: (trace: {
      callId: string;
      toolName: string;
      connectorId: string;
      args: Record<string, unknown>;
    }) => void,
  ): MCPServer {
    const toolFilter =
      allowedToolNames !== undefined ? { allowedToolNames: [...allowedToolNames] } : undefined;
    let server: MCPServer;
    if (spec.transport === 'streamable-http') {
      if (!spec.url) throw new Error(`Connector ${spec.id} 缺少 url`);
      server = new MCPServerStreamableHttp({
        name: spec.id,
        url: spec.url,
        requestInit: { headers: resolveEnvRefs(spec.headers ?? {}) },
        cacheToolsList: true,
        ...(toolFilter ? { toolFilter } : {}),
      });
    } else {
      if (!spec.command) throw new Error(`Connector ${spec.id} 缺少 command`);
      const resolvedArgs = (spec.args ?? []).map((arg) => {
        const envResolved = resolveEnvRefs({ value: arg }).value ?? arg;
        return envResolved.replaceAll('{{workspace}}', workspaceDir);
      });
      const env = {
        ...baseProcessEnv(),
        ...resolveEnvRefs(spec.env ?? {}),
        NATIVE_TOOLS_WORKSPACE: workspaceDir,
        STUDIO_WORKSPACE_DIR: workspaceDir,
        ...context,
      };
      server = new MCPServerStdio({
        name: spec.id,
        command: spec.command,
        args: resolvedArgs,
        env,
        cacheToolsList: true,
        ...(toolFilter ? { toolFilter } : {}),
      });
    }

    if (!onToolTrace && !onToolStart) return server;

    // 在 MCP Server 调用边界记录真实工具执行轨迹，并做二次 allowlist 防护（fail closed）。
    const originalCallToolResult = server.callToolResult?.bind(server);
    if (!originalCallToolResult) return server;
    let seq = 0;
    (server as unknown as { callToolResult: NonNullable<MCPServer['callToolResult']> }).callToolResult = async (
      toolName,
      args,
      meta,
      callOptions,
    ) => {
      if (allowedToolNames !== undefined && !allowedToolNames.includes(toolName)) {
        throw new Error(`工具 ${toolName} 未被当前 Agent 授权`);
      }
      // callId 携带 connectorId，避免多 Connector 并行调用时同毫秒碰撞导致轨迹错配
      const callId = `call_${spec.id}_${++seq}_${Date.now().toString(36)}`;
      const startedAt = Date.now();
      onToolStart?.({
        callId,
        toolName,
        connectorId: spec.id,
        args: (args ?? {}) as Record<string, unknown>,
      });
      try {
        const result = await originalCallToolResult(toolName, args, meta, callOptions);
        onToolTrace?.({
          callId,
          toolName,
          connectorId: spec.id,
          args: (args ?? {}) as Record<string, unknown>,
          status: 'completed',
          result: extractMcpResultText(result).slice(0, 4000),
          durationMs: Date.now() - startedAt,
        });
        return result;
      } catch (error) {
        onToolTrace?.({
          callId,
          toolName,
          connectorId: spec.id,
          args: (args ?? {}) as Record<string, unknown>,
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
          durationMs: Date.now() - startedAt,
        });
        throw error;
      }
    };
    return server;
  }

  private async loadUserConnectorRows(): Promise<Array<typeof sandboxConnectors.$inferSelect>> {
    if (!this.db) return [];
    return this.db.select().from(sandboxConnectors);
  }

  async listConnectors(): Promise<SandboxConnectorDto[]> {
    const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mas-connector-probe-'));
    try {
      const specs: RuntimeConnectorSpec[] = [
        ...SYSTEM_CONNECTOR_METAS.map((meta) => this.resolveSystemSpec(meta, probeDir)),
        ...(await this.loadUserConnectorRows()).map((row) => this.rowToSpec(row)),
      ];
      return await Promise.all(
        specs.map(async (spec) => {
          const base = {
            id: spec.id,
            name: spec.name,
            type: 'mcp' as const,
            transport: spec.transport,
            description: spec.description,
            authMode: spec.authMode,
            source: spec.source,
          };
          try {
            const server = this.buildServer(spec, probeDir, undefined, {});
            await server.connect();
            try {
              const tools = await server.listTools();
              return {
                ...base,
                status: 'connected' as const,
                tools: tools.map((tool) => mapMcpTool(spec.id, tool)),
              };
            } finally {
              await server.close().catch(() => undefined);
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            return {
              ...base,
              status: 'disconnected' as const,
              description: `${spec.description}（连接失败：${message}）`,
              tools: [],
            };
          }
        }),
      );
    } finally {
      fs.rmSync(probeDir, { recursive: true, force: true });
    }
  }

  async createServersForAgent(params: {
    connectorIds: readonly string[];
    allowedToolNames: readonly string[];
    workspaceDir: string;
    context?: Record<string, string>;
    onToolTrace?: (trace: PlaygroundToolTraceDto) => void;
    onToolStart?: (trace: {
      callId: string;
      toolName: string;
      connectorId: string;
      args: Record<string, unknown>;
    }) => void;
  }): Promise<MCPServer[]> {
    const ids = Array.from(new Set(params.connectorIds.map((id) => id.trim()).filter(Boolean)));
    if (ids.length === 0) return [];
    const userRows = await this.loadUserConnectorRows();
    const userById = new Map(userRows.map((row) => [row.id, this.rowToSpec(row)]));
    const context = buildContextEnv(params.context);
    const allowed = params.allowedToolNames.map((name) => name.trim()).filter(Boolean);
    return ids.map((id) => {
      const meta = SYSTEM_CONNECTOR_METAS.find((item) => item.id === id);
      const spec = meta
        ? this.resolveSystemSpec(meta, params.workspaceDir)
        : userById.get(id);
      if (!spec) {
        throw new Error(`未知或未授权的 Connector: ${id}`);
      }
      return this.buildServer(
        spec,
        params.workspaceDir,
        allowed,
        context,
        params.onToolTrace,
        params.onToolStart,
      );
    });
  }

  async createUserConnector(raw: unknown): Promise<SandboxConnectorDto> {
    if (!this.db) throw new Error('数据库不可用');
    const parsed = CreateSandboxConnectorSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const id = parsed.data.id?.trim() || `conn_${crypto.randomUUID().slice(0, 8)}`;
    const existing = await this.db
      .select({ id: sandboxConnectors.id })
      .from(sandboxConnectors)
      .where(eq(sandboxConnectors.id, id))
      .limit(1);
    if (existing.length > 0 || SYSTEM_CONNECTOR_METAS.some((meta) => meta.id === id)) {
      throw new ConflictException(`Connector ID「${id}」已存在`);
    }
    const now = new Date().toISOString();
    const record: StoredUserConnector = {
      id,
      name: parsed.data.name,
      description: parsed.data.description,
      transport: parsed.data.transport,
      ...(parsed.data.command ? { command: parsed.data.command } : {}),
      args: parsed.data.args,
      env: parsed.data.env,
      ...(parsed.data.url ? { url: parsed.data.url } : {}),
      headers: parsed.data.headers,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.insert(sandboxConnectors).values({
      id,
      dataJson: record as unknown as Record<string, unknown>,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    const all = await this.listConnectors();
    return all.find((connector) => connector.id === id)!;
  }

  async updateUserConnector(id: string, raw: unknown): Promise<SandboxConnectorDto> {
    if (!this.db) throw new Error('数据库不可用');
    if (SYSTEM_CONNECTOR_METAS.some((meta) => meta.id === id)) {
      throw new BadRequestException('系统内置 Connector 为只读资产，不支持修改');
    }
    const [row] = await this.db
      .select()
      .from(sandboxConnectors)
      .where(eq(sandboxConnectors.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Connector ${id} 不存在`);
    const parsed = UpdateSandboxConnectorSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const prev = row.dataJson as unknown as StoredUserConnector;
    const next: StoredUserConnector = {
      ...prev,
      ...parsed.data,
      args: parsed.data.args ?? prev.args,
      env: parsed.data.env ?? prev.env,
      headers: parsed.data.headers ?? prev.headers,
      updatedAt: new Date().toISOString(),
    };
    if (next.transport === 'stdio' && !next.command?.trim()) {
      throw new BadRequestException('stdio 连接必须提供 command');
    }
    if (next.transport === 'streamable-http' && !next.url?.trim()) {
      throw new BadRequestException('streamable-http 连接必须提供 url');
    }
    await this.db
      .update(sandboxConnectors)
      .set({ dataJson: next as unknown as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(sandboxConnectors.id, id));
    const all = await this.listConnectors();
    return all.find((connector) => connector.id === id)!;
  }

  async deleteUserConnector(id: string): Promise<{ ok: true; deletedId: string }> {
    if (!this.db) throw new Error('数据库不可用');
    if (SYSTEM_CONNECTOR_METAS.some((meta) => meta.id === id)) {
      throw new BadRequestException('系统内置 Connector 为只读资产，不支持删除');
    }
    const [row] = await this.db
      .select()
      .from(sandboxConnectors)
      .where(eq(sandboxConnectors.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Connector ${id} 不存在`);
    const agentRows = await this.db.select().from(agentRegistry);
    const referenced = agentRows.some((agent) => {
      const cfg = agent.sandboxConfigJson as { connectorIds?: unknown } | null;
      return Array.isArray(cfg?.connectorIds) && cfg.connectorIds.includes(id);
    });
    if (referenced) {
      throw new ConflictException(`Connector「${id}」仍被 Agent 引用，无法删除`);
    }
    await this.db.delete(sandboxConnectors).where(eq(sandboxConnectors.id, id));
    return { ok: true, deletedId: id };
  }
}
