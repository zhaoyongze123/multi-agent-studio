import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import {
  DefaultRequestHandler,
  InMemoryTaskStore,
} from '@a2a-js/sdk/server';
import {
  UserBuilder,
  agentCardHandler,
  jsonRpcHandler,
} from '@a2a-js/sdk/server/express';
import {
  CustomerBusinessAgentExecutor,
  TEST_AGENT_PROFILES,
  buildAgentCard,
  type TestAgentProfile,
} from './agents.js';
import { DeepSeekLlmAgentExecutor, type LlmAgentConfig } from './deepseek-agent.js';
import {
  IsolatedMockSystems,
  createMockSystemsRouter,
} from './mock-systems.js';

interface RegisteredAgentEntry {
  profile: TestAgentProfile;
  requestHandler: DefaultRequestHandler;
  isLlm: boolean;
  model?: string;
  baseUrl?: string;
  systemPrompt?: string;
}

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

export function createTestAgentApp(port: number): express.Express {
  const app = express();
  const baseUrl = `http://127.0.0.1:${port}`;
  const mockSystems = new IsolatedMockSystems();
  const registry = new Map<string, RegisteredAgentEntry>();

  app.use(express.json({ limit: '2mb' }));

  const registerLlmAgent = (cfg: LlmAgentConfig): RegisteredAgentEntry => {
    const profile: TestAgentProfile = {
      id: cfg.agentId,
      name: cfg.name,
      description: cfg.description || `LLM 智能体 (${cfg.model})`,
      skills: cfg.skills?.length ? cfg.skills : ['llm', cfg.model || 'deepseek-chat'],
    };
    const card = buildAgentCard(profile, baseUrl);
    const requestHandler = new DefaultRequestHandler(
      card,
      new InMemoryTaskStore(),
      new DeepSeekLlmAgentExecutor(cfg),
    );
    const entry: RegisteredAgentEntry = {
      profile,
      requestHandler,
      isLlm: true,
      model: cfg.model,
      baseUrl: cfg.baseUrl || process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      systemPrompt: cfg.systemPrompt,
    };
    registry.set(cfg.agentId, entry);
    return entry;
  };

  for (const profile of TEST_AGENT_PROFILES) {
    const card = buildAgentCard(profile, baseUrl);
    const requestHandler = new DefaultRequestHandler(
      card,
      new InMemoryTaskStore(),
      new CustomerBusinessAgentExecutor(profile.id, baseUrl),
    );
    registry.set(profile.id, { profile, requestHandler, isLlm: false });
  }

  // Register default DeepSeek general agent when DEEPSEEK_API_KEY is configured
  if (process.env.DEEPSEEK_API_KEY) {
    registerLlmAgent({
      agentId: 'deepseek-chat-agent',
      name: 'DeepSeek 通用智能体',
      description: '接入 DeepSeek API 的通用大模型 A2A Agent，支持流式输出与结构化结果返回',
      baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
      model: 'deepseek-chat',
      systemPrompt:
        '你是企业多智能体协作平台中的专业 AI 助手，请根据任务指令和输入参数给出清晰、准确、可执行的中文结果。',
      temperature: 0.3,
      maxTokens: 2048,
      skills: ['deepseek-chat', '通用分析', '流式生成'],
    });
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'agent-test-service', agents: registry.size });
  });

  app.use('/mock-systems', createMockSystemsRouter(mockSystems));

  app.get('/agents', (_req, res) => {
    res.json({
      agents: Array.from(registry.values()).map(({ profile }) => ({
        agentId: profile.id,
        name: profile.name,
        description: profile.description,
        cardUrl: `${baseUrl}/agents/${profile.id}/.well-known/agent-card.json`,
        baseUrl: `${baseUrl}/agents/${profile.id}`,
      })),
    });
  });

  app.post('/llm-agents', (req, res) => {
    const body = (req.body ?? {}) as Partial<LlmAgentConfig>;
    const agentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!agentId || !/^[a-zA-Z0-9_-]{2,64}$/.test(agentId)) {
      res.status(400).json({ message: 'agentId 仅允许 2-64 位字母、数字、下划线或连字符' });
      return;
    }
    if (!name) {
      res.status(400).json({ message: 'name 不能为空' });
      return;
    }
    const existing = registry.get(agentId);
    if (existing && !existing.isLlm) {
      res.status(409).json({ message: `内置测试 Agent「${agentId}」不可覆盖` });
      return;
    }

    const entry = registerLlmAgent({
      agentId,
      name,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : `LLM 智能体 (${body.model || 'deepseek-chat'})`,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl.trim() : undefined,
      apiKey: typeof body.apiKey === 'string' ? body.apiKey.trim() : undefined,
      model:
        typeof body.model === 'string' && body.model.trim()
          ? body.model.trim()
          : 'deepseek-chat',
      systemPrompt:
        typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
      temperature: typeof body.temperature === 'number' ? body.temperature : undefined,
      maxTokens: typeof body.maxTokens === 'number' ? body.maxTokens : undefined,
      skills: Array.isArray(body.skills) ? body.skills : undefined,
    });

    res.status(201).json({
      agent: {
        agentId: entry.profile.id,
        name: entry.profile.name,
        description: entry.profile.description,
        capabilities: entry.profile.skills,
        model: entry.model,
        baseUrl: entry.baseUrl,
        source: 'a2a-test',
        endpointUrl: `${baseUrl}/agents/${entry.profile.id}`,
      },
    });
  });

  app.delete('/llm-agents/:agentId', (req, res) => {
    const entry = registry.get(req.params.agentId);
    if (!entry) {
      res.status(404).json({ message: `Agent ${req.params.agentId} not found` });
      return;
    }
    if (!entry.isLlm) {
      res.status(409).json({ message: '内置测试 Agent 不可删除' });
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
