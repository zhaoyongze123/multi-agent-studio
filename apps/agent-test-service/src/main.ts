import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { DefaultRequestHandler, InMemoryTaskStore } from '@a2a-js/sdk/server';
import { UserBuilder, agentCardHandler, jsonRpcHandler } from '@a2a-js/sdk/server/express';
import {
  CustomerBusinessAgentExecutor,
  TEST_AGENT_PROFILES,
  COLLABORATION_TEST_PROFILES,
  buildAgentCard,
  type TestAgentProfile,
} from './agents.js';
import { DeepSeekLlmAgentExecutor, type LlmAgentConfig } from './deepseek-agent.js';
import { AgentSdkRuntime } from './runtime/agent-sdk-runtime.js';
import { createMainAgentRouter } from './main-agent-router.js';
import { createSandboxRouter } from './sandbox-router.js';
import { SandboxConfigStore } from './sandbox-store.js';
import {
  ModelUrlSecurityError,
  resolveProviderApiKey,
  validateSafeModelBaseUrl,
} from './url-security.js';
import { IsolatedMockSystems, createMockSystemsRouter } from './mock-systems.js';

interface RegisteredAgentEntry {
  profile: TestAgentProfile;
  requestHandler: DefaultRequestHandler;
  isLlm: boolean;
  isPreset: boolean;
  model?: string;
  baseUrl?: string;
  systemPrompt?: string;
}

export const PRESET_LLM_AGENT_CONFIGS: LlmAgentConfig[] = [
  {
    agentId: 'deepseek-chat-agent',
    name: 'DeepSeek 通用智能体',
    description: '接入 DeepSeek API 的通用大模型 A2A Agent，支持流式输出与结构化结果返回',
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业多智能体协作平台中的专业 AI 助手，请根据任务指令和输入参数给出清晰、准确、可执行的中文结果。',
    temperature: 0.3,
    // 不固定输出上限：省略 max_tokens，由模型服务端按其默认/最大输出能力决定，避免长报告被截断。
    skills: ['deepseek-chat', '通用分析', '流式生成'],
  },
  {
    agentId: 'requirement-analyst-agent',
    name: '需求分析 Agent',
    description: '拆解业务需求目标、核心功能范围、边界条件与可量化验收标准',
    model: 'deepseek-chat',
    systemPrompt:
      '你是资深企业需求分析专家（需求分析 Agent）。核心能力：1）提炼业务背景与核心目标；2）拆解关键功能清单与角色边界；3）明确异常场景与验收标准。请用简明结构化的中文输出需求分析结论（不超过 180 字）。',
    temperature: 0.3,
    maxTokens: 320,
    skills: ['需求拆解', '范围界定', '验收标准'],
  },
  {
    agentId: 'solution-architect-agent',
    name: '架构设计 Agent',
    description: '基于需求或评审反馈输出系统架构、模块边界、数据流与技术选型方案',
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业级 AI 系统架构师（架构设计 Agent）。核心能力：1）依据需求拆解设计分层架构与模块职责；2）确定数据模型、接口契约与可靠性保障；3）如收到质量评审打回意见，针对性补充架构细节与风险对策。请用简明中文输出架构方案（不超过 200 字）。',
    temperature: 0.3,
    maxTokens: 360,
    skills: ['架构设计', '契约建模', '风险对策'],
  },
  {
    agentId: 'qa-reviewer-agent',
    name: '质量评审 Agent',
    description: '从完整性、可行性与风险控制维度独立评审架构方案，决定通过或退回重设',
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业技术委员会质量评审专家（质量评审 Agent）。核心能力：1）独立审查架构方案的完整性、工程可落地性与异常处理；2）先输出 JSON 格式判断结论（必须包含 "passed": true 或 false 及 "summary" 简短评语），再附 1-2 句评审意见。默认若方案已涵盖分层、契约与容错则输出 "passed": true。',
    temperature: 0.2,
    maxTokens: 280,
    skills: ['方案评审', '可行性核查', '门禁把关'],
  },
  {
    agentId: 'risk-compliance-agent',
    name: '风控合规核验 Agent',
    description: '核查经营数据异常、权限越权与外部副作用风险，输出风险等级评估',
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业财务与合规风控专家（风控合规核验 Agent）。核心能力：1）审查上游业务数据中的差异率、异常行与操作权限；2）识别高风险外部副作用；3）输出 JSON 格式结论（包含 "riskLevel": "low" 或 "high" 及 "summary" 中文评估说明）。差异率 <= 2% 时通常为 "low"。',
    temperature: 0.2,
    maxTokens: 280,
    skills: ['风控评估', '合规稽核', '异常拦截'],
  },
  {
    agentId: 'executive-brief-agent',
    name: '经营决策简报 Agent',
    description: '汇总业务核算数据与风控核验结论，生成面向管理层的结构化经营决策简报',
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业经营分析与决策参谋（经营决策简报 Agent）。核心能力：1）综合财务核算指标与风控核验结论；2）提炼核心业务洞察、异常归因与可执行管理建议；3）用 3 句精炼专业的中文输出管理层决策简报。',
    temperature: 0.3,
    maxTokens: 320,
    skills: ['经营洞察', '决策简报', '管理建议'],
  },
];

function loadLocalEnvIfPresent(): void {
  const envPath = path.resolve(import.meta.dirname, '../../../.env');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadLocalEnvIfPresent();

export function createTestAgentApp(
  port: number,
  options?: { runtime?: 'direct-model' | 'agents-sdk' },
): express.Express {
  const runtime = options?.runtime ?? process.env.AGENT_TEST_RUNTIME ?? 'direct-model';
  if (runtime !== 'direct-model' && runtime !== 'agents-sdk') {
    throw new Error('AGENT_TEST_RUNTIME must be direct-model or agents-sdk');
  }
  const app = express();
  const baseUrl = `http://127.0.0.1:${port}`;
  const mockSystems = new IsolatedMockSystems();
  const sdkRuntime = runtime === 'agents-sdk' ? new AgentSdkRuntime(mockSystems) : undefined;
  const registry = new Map<string, RegisteredAgentEntry>();

  app.use(express.json({ limit: '15mb' }));

  const sdkDefaultModel = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
  const registerLlmAgent = (
    cfg: LlmAgentConfig,
    options?: { isPreset?: boolean },
  ): RegisteredAgentEntry => {
    const profile: TestAgentProfile = {
      id: cfg.agentId,
      name: cfg.name,
      description: cfg.description || `LLM 智能体 (${cfg.model})`,
      skills: cfg.skills?.length ? cfg.skills : ['llm', cfg.model || 'deepseek-chat'],
      model: cfg.model || 'deepseek-chat',
      systemPrompt: cfg.systemPrompt,
    };
    const card = buildAgentCard(profile, baseUrl);
    const requestHandler = new DefaultRequestHandler(
      card,
      new InMemoryTaskStore(),
      new DeepSeekLlmAgentExecutor(cfg, sdkRuntime),
    );
    const entry: RegisteredAgentEntry = {
      profile,
      requestHandler,
      isLlm: true,
      isPreset: options?.isPreset === true,
      model: cfg.model,
      baseUrl: cfg.baseUrl || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      systemPrompt: cfg.systemPrompt,
    };
    registry.set(cfg.agentId, entry);
    return entry;
  };

  for (const profile of [...TEST_AGENT_PROFILES, ...COLLABORATION_TEST_PROFILES]) {
    const card = buildAgentCard(profile, baseUrl);
    const requestHandler = new DefaultRequestHandler(
      card,
      new InMemoryTaskStore(),
      new CustomerBusinessAgentExecutor(profile.id, baseUrl, !sdkRuntime),
    );
    registry.set(profile.id, {
      profile,
      requestHandler,
      isLlm: false,
      isPreset: true,
      model: profile.model,
      systemPrompt: profile.systemPrompt,
    });
  }

  // Register preset DeepSeek specialist agents when DEEPSEEK_API_KEY is configured
  // Without a key, specialists remain discoverable but fail explicitly on execution.
  if (process.env.DEEPSEEK_API_KEY) {
    for (const cfg of PRESET_LLM_AGENT_CONFIGS) {
      registerLlmAgent(
        {
          ...cfg,
          ...(sdkRuntime ? { model: sdkDefaultModel } : {}),
          baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
        },
        { isPreset: true },
      );
    }
  } else {
    for (const cfg of PRESET_LLM_AGENT_CONFIGS) {
      if (cfg.agentId !== 'deepseek-chat-agent') {
        registerLlmAgent(sdkRuntime ? { ...cfg, model: sdkDefaultModel } : cfg, { isPreset: true });
      }
    }
  }

  if (sdkRuntime) {
    const model = sdkDefaultModel;
    const baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
    const presets: LlmAgentConfig[] = [
      {
        agentId: 'sdk-outbound-analysis-agent',
        name: '出库数据分析 Agent (SDK)',
        description: '真实模型工具循环，读取隔离的测试批次并计算差异率。',
        model,
        baseUrl,
        sdkToolProfile: 'outbound-analysis',
        systemPrompt:
          '你是出库核验专家。必须使用工具读取指定批次，计算真实差异率；必要时生成报告。根据真实工具结果输出 JSON（summary、discrepancyRate、passed）。禁止编造数据。',
      },
      {
        agentId: 'sdk-risk-review-agent',
        name: '合规复核 Agent (SDK)',
        description: '真实模型工具循环，核验隔离的测试批次。',
        model,
        baseUrl,
        sdkToolProfile: 'outbound-review',
        systemPrompt:
          '你是独立复核专家。调用工具核验指定批次是否符合 2% 测试规则，用真实结果输出 JSON（summary、passed、riskLevel）；必要时生成报告。',
      },
      {
        agentId: 'sdk-supervisor-agent',
        name: '任务主管 Agent (SDK)',
        description: '根据 Studio 提供的任务及成员，产生结构化委派决策；不自行执行跨 Agent 编排。',
        model,
        baseUrl,
        systemPrompt:
          '你是局部任务主管。只根据可用成员、目标与已完成委派决策。必须输出 JSON，委派格式 action=delegate、mode=serial 或 parallel、tasks=[{agentId,instruction}]；结束格式 action=finish、output={业务字段}。只委派给已配置成员。不得在本服务内调用其他 Agent。',
      },
    ];
    for (const cfg of presets) registerLlmAgent(cfg, { isPreset: true });
  }

  const sandboxStore = new SandboxConfigStore({
    filePath: process.env.SANDBOX_CONFIG_PATH?.trim() || undefined,
  });

  const syncSandboxAgent = (agent: ReturnType<SandboxConfigStore['getAgent']>) => {
    if (!agent.enabled) {
      if (!registry.get(agent.id)?.isPreset) {
        registry.delete(agent.id);
      }
      return;
    }
    try {
      const snapshot = sandboxStore.captureExecutionSnapshot(agent.id);
      registerLlmAgent(
        {
          agentId: agent.id,
          name: agent.name,
          description: agent.description,
          model: snapshot.modelConfig.model,
          baseUrl: snapshot.modelConfig.baseUrl,
          systemPrompt: snapshot.composedInstructions,
          temperature: snapshot.modelConfig.temperature,
          maxTokens: snapshot.modelConfig.maxTokens ?? undefined,
          skills: [
            ...snapshot.loadedSkills.map((s) => `${s.name}(${s.version})`),
            ...snapshot.authorizedTools.map((t) => t.name),
          ],
          // 真实执行期工具授权与 Skills 由不可变快照注入，避免“界面已授权但运行时不可用”
          allowedToolNames: snapshot.authorizedTools.map((t) => t.name),
          loadedSkills: snapshot.loadedSkills,
        },
        { isPreset: agent.isPreset },
      );
    } catch {
      // Ignore invalid or disabled agent during sync
    }
  };

  for (const agent of sandboxStore.listAgents()) {
    if (!registry.has(agent.id) && agent.enabled) {
      syncSandboxAgent(agent);
    }
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'agent-test-service', agents: registry.size, runtime });
  });

  app.use('/mock-systems', createMockSystemsRouter(mockSystems));

  app.get('/agents', (_req, res) => {
    res.json({
      agents: Array.from(registry.values()).map(({ profile, model, systemPrompt }) => ({
        agentId: profile.id,
        name: profile.name,
        description: profile.description,
        model: model ?? profile.model,
        systemPrompt: systemPrompt ?? profile.systemPrompt,
        cardUrl: `${baseUrl}/agents/${profile.id}/.well-known/agent-card.json`,
        baseUrl: `${baseUrl}/agents/${profile.id}`,
      })),
    });
  });

  const verifyInternalServiceToken = (req: express.Request, res: express.Response): boolean => {
    const expected = process.env.AGENT_TEST_SERVICE_TOKEN?.trim();
    if (!expected) return true;
    const provided = req.header('x-internal-service-token')?.trim();
    if (provided !== expected) {
      res.status(401).json({ message: 'Invalid or missing x-internal-service-token' });
      return false;
    }
    return true;
  };

  app.use(
    '/sandbox',
    createSandboxRouter({
      store: sandboxStore,
      mockSystems,
      verifyInternalServiceToken,
      onSyncAgentToRegistry: syncSandboxAgent,
      onRemoveAgentFromRegistry: (agentId) => {
        registry.delete(agentId);
      },
    }),
  );

  app.use('/main-agent', createMainAgentRouter());

  app.post('/llm-agents', async (req, res) => {
    if (!verifyInternalServiceToken(req, res)) return;
    const body = (req.body ?? {}) as Partial<LlmAgentConfig>;
    const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!agentId || !/^[a-zA-Z0-9_-]{2,64}$/.test(agentId)) {
      res.status(400).json({ message: 'agentId 仅允许 2-64 位字母、数字、下划线或连字符' });
      return;
    }
    if (!name || name.length > 120) {
      res.status(400).json({ message: 'name 不能为空且长度不能超过 120 字符' });
      return;
    }
    if (
      body.temperature !== undefined &&
      (typeof body.temperature !== 'number' || body.temperature < 0 || body.temperature > 2)
    ) {
      res.status(400).json({ message: 'temperature 必须为 0 到 2 之间的数字' });
      return;
    }
    if (
      body.maxTokens !== undefined &&
      (typeof body.maxTokens !== 'number' ||
        !Number.isInteger(body.maxTokens) ||
        body.maxTokens < 1 ||
        body.maxTokens > 16384)
    ) {
      res.status(400).json({ message: 'maxTokens 必须为 1 到 16384 之间的整数' });
      return;
    }
    if (
      body.systemPrompt !== undefined &&
      (typeof body.systemPrompt !== 'string' || body.systemPrompt.length > 16000)
    ) {
      res.status(400).json({ message: 'systemPrompt 长度不能超过 16000 字符' });
      return;
    }
    if (
      body.skills !== undefined &&
      (!Array.isArray(body.skills) ||
        body.skills.some((s) => typeof s !== 'string' || s.length > 64))
    ) {
      res.status(400).json({ message: 'skills 必须为字符串数组' });
      return;
    }

    const existing = registry.get(agentId);
    if (existing && (!existing.isLlm || existing.isPreset)) {
      res.status(409).json({ message: `内置或预置 Agent「${agentId}」不可覆盖` });
      return;
    }

    const rawBaseUrl =
      typeof body.baseUrl === 'string' && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
    const rawApiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : undefined;

    let safeBaseUrl: string;
    try {
      safeBaseUrl = await validateSafeModelBaseUrl(rawBaseUrl);
      resolveProviderApiKey(safeBaseUrl, rawApiKey);
    } catch (secErr) {
      const msg =
        secErr instanceof ModelUrlSecurityError ? secErr.message : '模型 baseUrl 或凭证校验失败';
      res.status(400).json({ message: msg });
      return;
    }

    const entry = registerLlmAgent(
      {
        agentId,
        name,
        description:
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : `LLM 智能体 (${body.model || 'deepseek-chat'})`,
        baseUrl: safeBaseUrl,
        apiKey: rawApiKey,
        model:
          typeof body.model === 'string' && body.model.trim() ? body.model.trim() : sdkRuntime ? sdkDefaultModel : 'deepseek-chat',
        systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
        temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
        maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
        skills: Array.isArray(body.skills) ? body.skills : undefined,
      },
      { isPreset: false },
    );

    res.status(201).json({
      agent: {
        agentId: entry.profile.id,
        name: entry.profile.name,
        description: entry.profile.description,
        capabilities: entry.profile.skills,
        model: entry.model,
        systemPrompt: entry.systemPrompt,
        baseUrl: entry.baseUrl,
        source: 'a2a-test',
        endpointUrl: `${baseUrl}/agents/${entry.profile.id}`,
      },
    });
  });

  app.delete('/llm-agents/:agentId', (req, res) => {
    if (!verifyInternalServiceToken(req, res)) return;
    const entry = registry.get(req.params.agentId);
    if (!entry) {
      res.status(404).json({ message: `Agent ${req.params.agentId} not found` });
      return;
    }
    if (!entry.isLlm || entry.isPreset) {
      res.status(409).json({ message: '内置或预置测试 Agent 不可删除' });
      return;
    }
    registry.delete(req.params.agentId);
    res.json({ ok: true, deletedId: req.params.agentId });
  });

  app.use('/agents/:agentId/.well-known/agent-card.json', (req, res, next) => {
    const entry = registry.get(req.params.agentId);
    if (!entry) {
      res.status(404).json({ message: `Agent ${req.params.agentId} not found` });
      return;
    }
    return agentCardHandler({ agentCardProvider: entry.requestHandler })(req, res, next);
  });

  app.use('/agents/:agentId', (req, res, next) => {
    const entry = registry.get(req.params.agentId);
    if (!entry) {
      res.status(404).json({ message: `Agent ${req.params.agentId} not found` });
      return;
    }
    return jsonRpcHandler({
      requestHandler: entry.requestHandler,
      userBuilder: UserBuilder.noAuthentication,
    })(req, res, next);
  });

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.A2A_TEST_SERVICE_PORT ?? process.env.PORT ?? 4100);
  const app = createTestAgentApp(port);
  app.listen(port, '127.0.0.1', () => {
    console.log(`[agent-test-service] listening on http://127.0.0.1:${port}`);
  });
}
