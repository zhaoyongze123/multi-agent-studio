import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  Runner,
  type AgentInputItem,
  type MCPServer,
  type ModelResponse,
  type OutputGuardrail,
  type RunStreamEvent,
  type Session,
  type Tool,
} from '@openai/agents-core';
import type {
  PlaygroundToolTraceDto,
  SandboxAgentConfigDto,
  SandboxModelConfigDto,
  SandboxSkillDto,
} from '@studio/agent-protocol';
import { eq, inArray } from 'drizzle-orm';
import type { StudioDb } from '../../../db/client.js';
import { agentRegistry, sandboxModels, sandboxSkills } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';
import { NativeAgentFactory } from './agent-factory.js';
import {
  NativeCapabilityAssembler,
  type AgentCapabilityProfile,
} from './capability-assembler.js';
import { NativeMcpConnectorRegistry } from './mcp-connector.registry.js';
import { NativeModelAdapter, type ResolvedNativeModel } from './model-adapter.js';
import type { ManagedSandboxHandle } from './sandbox-manager.js';

/**
 * 统一 Native Agent 配置解析与执行中心。
 *
 * 同一个 Agent 无论作为应用对话主 Agent、工作流节点 Agent 还是 Playground 调试对象，
 * 都必须从同一份注册表配置加载模型、系统提示词、Skills、MCP Connectors 与工具授权，
 * 并经过同一条执行链路（MCP 建连、能力装配、Runner 执行、工作区输入/产物）。
 * 各入口只负责提供运行上下文差异（应用附加指令、结构化输出提示、会话历史、信号等）。
 */

export interface ResolvedNativeAgentConfig {
  agentId: string;
  name: string;
  description: string;
  systemPrompt: string;
  modelConfigId: string;
  skillIds: string[];
  connectorIds: string[];
  allowedToolNames: string[];
  skills: SandboxSkillDto[];
  status: string;
  version: number;
  assetKind: 'system' | 'user';
  /** 是否同时声明了 Connector 与工具白名单（fail-closed：缺一不可） */
  hasToolAccess: boolean;
}

export interface NativeWorkspaceInput {
  name: string;
  contentBase64?: string;
  contentText?: string;
}

export interface ComposeNativeInstructionsOptions {
  workspaceDir?: string;
  /** 入口级附加指令（应用角色说明、对话规则、结构化输出提示等） */
  extraInstructions?: Array<string | null | undefined>;
  /** 工作流等结构化输出入口的 JSON 约束提示 */
  structuredOutputHint?: string;
}

export interface NativeWorkspaceOutputFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

export interface NativeToolStartTrace {
  callId: string;
  toolName: string;
  connectorId: string;
  args: Record<string, unknown>;
}

/** Runner 流式运行结果的最小结构契约，供各入口消费而不绑定具体泛型 */
export interface NativeAgentRunStream extends AsyncIterable<RunStreamEvent> {
  readonly finalOutput: unknown;
  readonly rawResponses: ModelResponse[];
  readonly completed: Promise<void>;
}

export interface RunNativeAgentParams<T> {
  agent: ResolvedNativeAgentConfig;
  model: ResolvedNativeModel;
  instructions: string;
  workspaceDir: string;
  input: string | AgentInputItem[];
  maxTurns: number;
  signal?: AbortSignal;
  tools?: Tool<unknown>[];
  /** 启用 SDK Sandbox 能力（filesystem/shell/skills）时传入 */
  capabilityProfile?: AgentCapabilityProfile;
  /** 覆盖默认输出护栏；不传时使用能力装配器的默认护栏 */
  outputGuardrails?: OutputGuardrail[];
  session?: Session;
  sandbox?: { client: ManagedSandboxHandle['client']; session: ManagedSandboxHandle['session'] };
  context?: Record<string, string>;
  /** 工具调用开始时的轨迹回调（用于按真实时序写入 running 状态） */
  onToolStart?: (trace: NativeToolStartTrace) => void;
  onToolTrace?: (trace: PlaygroundToolTraceDto) => void;
  consume: (stream: NativeAgentRunStream) => Promise<T>;
}

export function inferWorkspaceMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.json') return 'application/json';
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.docx')
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === '.xlsx')
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.csv') return 'text/csv';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.md') return 'text/markdown';
  return 'text/plain';
}

export async function listWorkspaceFilesRecursive(
  dir: string,
  base = '',
): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(path.join(dir, base), { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const rel = base ? path.posix.join(base, entry.name) : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listWorkspaceFilesRecursive(dir, rel)));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

@Injectable()
export class NativeAgentRuntimeService {
  constructor(
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() private readonly modelAdapter: NativeModelAdapter = new NativeModelAdapter(),
    @Optional() private readonly agentFactory: NativeAgentFactory = new NativeAgentFactory(),
    @Optional()
    private readonly capabilityAssembler: NativeCapabilityAssembler = new NativeCapabilityAssembler(),
    @Optional()
    private readonly connectorRegistry: NativeMcpConnectorRegistry = new NativeMcpConnectorRegistry(),
  ) {}

  /** 构造一个空配置占位（注册表无记录时的降级定义，仍走同一执行链路） */
  createFallbackAgentConfig(agentId: string): ResolvedNativeAgentConfig {
    return {
      agentId,
      name: agentId,
      description: '',
      systemPrompt: '',
      modelConfigId: '',
      skillIds: [],
      connectorIds: [],
      allowedToolNames: [],
      skills: [],
      status: 'published',
      version: 1,
      assetKind: 'user',
      hasToolAccess: false,
    };
  }

  async resolveAgent(
    agentId: string | null | undefined,
  ): Promise<ResolvedNativeAgentConfig | null> {
    const normalizedId = agentId?.trim();
    if (!normalizedId || !this.db) return null;
    const [row] = await this.db
      .select()
      .from(agentRegistry)
      .where(eq(agentRegistry.agentId, normalizedId))
      .limit(1);
    if (!row) return null;

    const rawCfg = (
      row.sandboxConfigJson && typeof row.sandboxConfigJson === 'object'
        ? row.sandboxConfigJson
        : {}
    ) as Partial<SandboxAgentConfigDto> & { modelConfigId?: string };
    const status = String(rawCfg.status ?? row.status ?? 'published');
    // 归档 Agent 不再参与任何入口执行
    if (status === 'archived') return null;

    const skillIds = Array.isArray(rawCfg.skillIds)
      ? rawCfg.skillIds.filter((id): id is string => typeof id === 'string')
      : Array.isArray(row.skillsJson)
        ? row.skillsJson.filter((id): id is string => typeof id === 'string')
        : [];
    const connectorIds = Array.isArray(rawCfg.connectorIds)
      ? rawCfg.connectorIds.filter((id): id is string => typeof id === 'string')
      : [];
    const allowedToolNames = Array.isArray(rawCfg.allowedToolNames)
      ? rawCfg.allowedToolNames.filter((name): name is string => typeof name === 'string')
      : [];
    const skills = await this.resolveSkills(skillIds);

    return {
      agentId: row.agentId,
      name: rawCfg.name || row.name,
      description: rawCfg.description || row.description || '',
      systemPrompt: (row.systemPrompt || rawCfg.systemPrompt || '').trim(),
      modelConfigId: (rawCfg.modelConfigId || row.modelId || '').trim(),
      skillIds: [...skillIds],
      connectorIds: [...connectorIds],
      allowedToolNames: [...allowedToolNames],
      skills,
      status,
      version: Number(rawCfg.version ?? row.version ?? 1),
      assetKind: rawCfg.assetKind === 'system' ? 'system' : 'user',
      hasToolAccess: connectorIds.length > 0 && allowedToolNames.length > 0,
    };
  }

  async resolveSkills(skillIds: readonly string[]): Promise<SandboxSkillDto[]> {
    if (!this.db || skillIds.length === 0) return [];
    const rows = await this.db
      .select()
      .from(sandboxSkills)
      .where(inArray(sandboxSkills.id, [...skillIds]));
    const byId = new Map(rows.map((row) => [row.id, row.dataJson]));
    // 保持 Agent 配置中声明的技能顺序
    return skillIds
      .map((id) => byId.get(id))
      .filter((skill): skill is SandboxSkillDto => Boolean(skill));
  }

  /**
   * 解析运行时模型：优先使用 Agent 绑定的模型配置，其次默认模型，最后回退到环境变量默认模型。
   * 对话主 Agent 入口会先以对话所选模型覆盖本方法结果，保持“对话选择优先”。
   */
  async resolveModel(modelConfigId?: string): Promise<ResolvedNativeModel> {
    let modelConfig: SandboxModelConfigDto | undefined;
    if (this.db) {
      const rows = await this.db.select().from(sandboxModels);
      const desiredId = modelConfigId?.trim();
      modelConfig =
        (desiredId
          ? rows.find((row) => row.id === desiredId)?.dataJson
          : undefined) ?? rows.find((row) => row.dataJson.isDefault)?.dataJson;
    }
    if (modelConfig) {
      const apiKey = process.env[modelConfig.apiKeyEnvRef]?.trim() ?? '';
      if (apiKey) {
        return this.modelAdapter.resolveModel({
          modelId: modelConfig.model,
          baseUrl: modelConfig.baseUrl,
          apiKey,
          ...(typeof modelConfig.temperature === 'number'
            ? { temperature: modelConfig.temperature }
            : {}),
          ...(modelConfig.maxTokens ? { maxTokens: modelConfig.maxTokens } : {}),
        });
      }
    }
    return this.modelAdapter.resolveModel();
  }

  resolveWorkspace(namespace: string, id: string): string {
    return this.connectorRegistry.resolveWorkspaceDir(namespace, id);
  }

  /** 组装统一指令：Agent 系统提示词 + 入口附加指令 + Skills + 工具与工作区说明 + 结构化输出约束 */
  composeInstructions(
    agent: ResolvedNativeAgentConfig,
    options: ComposeNativeInstructionsOptions = {},
  ): string {
    const skillSection =
      agent.skills.length > 0
        ? `【已授权业务技能】\n${agent.skills
            .map(
              (skill) =>
                `- ${skill.name} (${skill.version})：${skill.description}\n${skill.content}`,
            )
            .join('\n\n')}`
        : '';
    const toolSection =
      agent.hasToolAccess && options.workspaceDir
        ? `【工具与工作区】\n已授权 MCP 工具：${agent.allowedToolNames.join(', ')}。工作区目录：${options.workspaceDir}，输入文件位于 inputs/；生成的交付文件请写入 outputs/（相对路径）。所有工具调用都会真实执行。`
        : '';
    return [
      agent.systemPrompt,
      ...(options.extraInstructions ?? []).map((part) => part?.trim() ?? ''),
      skillSection,
      toolSection,
      options.structuredOutputHint?.trim() ?? '',
    ]
      .filter((part) => part.length > 0)
      .join('\n\n');
  }

  /** 将附件等输入写入隔离工作区 inputs/，供文件系统与文档解析工具读取 */
  async materializeWorkspaceInputs(
    workspaceDir: string,
    inputs: readonly NativeWorkspaceInput[],
  ): Promise<string[]> {
    const written: string[] = [];
    for (const input of inputs) {
      const safeName = path.posix.basename(input.name || 'input.txt');
      if (!safeName || safeName === '.' || safeName === '..') continue;
      const target = path.join(workspaceDir, 'inputs', safeName);
      if (input.contentBase64) {
        await fs.writeFile(target, Buffer.from(input.contentBase64, 'base64'));
        written.push(safeName);
      } else if (typeof input.contentText === 'string') {
        await fs.writeFile(target, input.contentText, 'utf8');
        written.push(safeName);
      }
    }
    return written;
  }

  /** 读取工作区 outputs/ 中真实生成的交付文件 */
  async listWorkspaceOutputs(workspaceDir: string): Promise<NativeWorkspaceOutputFile[]> {
    const outputsDir = path.join(workspaceDir, 'outputs');
    const files = await listWorkspaceFilesRecursive(outputsDir);
    const result: NativeWorkspaceOutputFile[] = [];
    for (const relPath of files) {
      const absPath = path.join(outputsDir, relPath);
      const bytes = new Uint8Array(await fs.readFile(absPath));
      result.push({
        name: path.posix.basename(relPath),
        mimeType: inferWorkspaceMimeType(relPath),
        sizeBytes: bytes.byteLength,
        bytes,
      });
    }
    return result;
  }

  /**
   * 共享执行器：按 Agent 配置创建并连接 MCP Servers、装配能力、执行 Runner 流式运行。
   * 各入口通过 consume 消费流并抽取各自的最终结果，不再自行拼装工具与指令。
   */
  async runAgent<T>(params: RunNativeAgentParams<T>): Promise<T> {
    const { agent, model, workspaceDir } = params;
    const servers = agent.hasToolAccess
      ? await this.connectorRegistry.createServersForAgent({
          connectorIds: agent.connectorIds,
          allowedToolNames: agent.allowedToolNames,
          workspaceDir,
          ...(params.context ? { context: params.context } : {}),
          ...(params.onToolStart ? { onToolStart: params.onToolStart } : {}),
          ...(params.onToolTrace ? { onToolTrace: params.onToolTrace } : {}),
        })
      : [];
    const assembled = this.capabilityAssembler.assemble(params.capabilityProfile ?? {});
    const outputGuardrails = params.outputGuardrails ?? assembled.outputGuardrails;
    const runner = new Runner({ tracingDisabled: true, traceIncludeSensitiveData: false });

    const execute = async (connectedServers: readonly MCPServer[]): Promise<T> => {
      const sdkAgent = this.agentFactory.createAgent({
        name: agent.name || agent.agentId,
        instructions: params.instructions,
        model: model.model,
        modelSettings: model.modelSettings,
        ...(params.tools && params.tools.length > 0 ? { tools: params.tools } : {}),
        ...(connectedServers.length > 0 ? { mcpServers: [...connectedServers] } : {}),
        ...(params.capabilityProfile && assembled.capabilities.length > 0
          ? { capabilities: assembled.capabilities }
          : {}),
        ...(outputGuardrails.length > 0 ? { outputGuardrails } : {}),
      });
      const stream = await runner.run(sdkAgent, params.input, {
        stream: true,
        maxTurns: params.maxTurns,
        ...(params.signal ? { signal: params.signal } : {}),
        ...(params.session ? { session: params.session } : {}),
        ...(params.sandbox ? { sandbox: params.sandbox } : {}),
      });
      return params.consume(stream);
    };

    return servers.length > 0
      ? this.capabilityAssembler.withConnectedMcpServers(servers, execute)
      : execute([]);
  }
}
