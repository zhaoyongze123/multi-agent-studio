import crypto from 'node:crypto';
import express from 'express';
import type {
  PlaygroundMessageDto,
  PlaygroundSessionDto,
  PlaygroundToolTraceDto,
  SandboxAgentConfigDto,
} from '@studio/agent-protocol';
import type { IsolatedMockSystems } from './mock-systems.js';
import { AgentSdkRuntime } from './runtime/agent-sdk-runtime.js';
import { SandboxConfigStore, SandboxStoreError } from './sandbox-store.js';

export interface SandboxRouterOptions {
  store: SandboxConfigStore;
  mockSystems: IsolatedMockSystems;
  verifyInternalServiceToken: (req: express.Request, res: express.Response) => boolean;
  onSyncAgentToRegistry?: (agent: SandboxAgentConfigDto) => void;
  onRemoveAgentFromRegistry?: (agentId: string) => void;
}

export function createSandboxRouter(options: SandboxRouterOptions): express.Router {
  const { store, mockSystems, verifyInternalServiceToken } = options;
  const router = express.Router();
  const sdkRuntime = new AgentSdkRuntime(mockSystems);
  const sessions = new Map<string, PlaygroundSessionDto>();
  const activeControllers = new Map<string, AbortController>();

  const wrap =
    (fn: (req: express.Request, res: express.Response) => Promise<void> | void) =>
    async (req: express.Request, res: express.Response) => {
      if (!verifyInternalServiceToken(req, res)) return;
      try {
        await fn(req, res);
      } catch (err) {
        if (err instanceof SandboxStoreError) {
          res.status(err.status).json({ message: err.message, details: err.details });
          return;
        }
        res.status(500).json({ message: err instanceof Error ? err.message : String(err) });
      }
    };

  // --- Models ---
  router.get(
    '/models',
    wrap((_req, res) => {
      res.json({
        models: store.listModels(),
        allowedApiKeyEnvRefs: store.getAllowedEnvRefs(),
      });
    }),
  );
  router.post(
    '/models',
    wrap(async (req, res) => {
      const model = await store.createModel(req.body);
      res.status(201).json({ model });
    }),
  );
  router.patch(
    '/models/:id',
    wrap(async (req, res) => {
      const model = await store.updateModel(String(req.params.id), req.body);
      res.json({ model });
    }),
  );
  router.delete(
    '/models/:id',
    wrap(async (req, res) => {
      const result = await store.deleteModel(String(req.params.id));
      res.json(result);
    }),
  );

  // --- Skills ---
  router.get(
    '/skills',
    wrap((_req, res) => {
      res.json({ skills: store.listSkills() });
    }),
  );
  router.post(
    '/skills',
    wrap(async (req, res) => {
      const skill = await store.createSkill(req.body);
      res.status(201).json({ skill });
    }),
  );
  router.patch(
    '/skills/:id',
    wrap(async (req, res) => {
      const skill = await store.updateSkill(String(req.params.id), req.body);
      res.json({ skill });
    }),
  );
  router.delete(
    '/skills/:id',
    wrap(async (req, res) => {
      const result = await store.deleteSkill(String(req.params.id));
      res.json(result);
    }),
  );

  // --- Connectors (read-only discovered tools catalog) ---
  router.get(
    '/connectors',
    wrap((_req, res) => {
      res.json({ connectors: store.listConnectors() });
    }),
  );

  // --- Agents ---
  router.get(
    '/agents',
    wrap((_req, res) => {
      res.json({ agents: store.listAgents() });
    }),
  );
  router.post(
    '/agents',
    wrap(async (req, res) => {
      const agent = await store.createAgent(req.body);
      options.onSyncAgentToRegistry?.(agent);
      res.status(201).json({ agent });
    }),
  );
  const handleUpdateAgent = wrap(async (req, res) => {
    const agent = await store.updateAgent(String(req.params.id), req.body);
    options.onSyncAgentToRegistry?.(agent);
    res.json({ agent });
  });
  router.patch('/agents/:id', handleUpdateAgent);
  router.put('/agents/:id', handleUpdateAgent);
  router.post(
    '/agents/:id/publish',
    wrap(async (req, res) => {
      const agent = await store.publishAgent(String(req.params.id), req.body);
      options.onSyncAgentToRegistry?.(agent);
      res.json({ agent });
    }),
  );
  for (const action of ['disable', 'archive', 'restore'] as const) {
    router.post(
      `/agents/:id/${action}`,
      wrap(async (req, res) => {
        const agent = await store.setAgentLifecycle(String(req.params.id), action);
        options.onSyncAgentToRegistry?.(agent);
        res.json({ agent });
      }),
    );
  }
  router.delete(
    '/agents/:id',
    wrap(async (req, res) => {
      const id = String(req.params.id);
      const result = await store.deleteAgent(id);
      options.onRemoveAgentFromRegistry?.(id);
      res.json(result);
    }),
  );

  // --- Playground (ephemeral debug sessions with real SDK streaming + tool tracing) ---
  router.get(
    '/playground/sessions',
    wrap((_req, res) => {
      res.json({
        sessions: Array.from(sessions.values()).sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        ),
      });
    }),
  );

  router.post(
    '/playground/sessions',
    wrap((req, res) => {
      const agentId = typeof req.body?.agentId === 'string' ? req.body.agentId.trim() : '';
      const agent = store.getAgent(agentId);
      const now = new Date().toISOString();
      const session: PlaygroundSessionDto = {
        id: `pg_${crypto.randomUUID().slice(0, 12)}`,
        agentId: agent.id,
        agentName: agent.name,
        runId: `pg_run_${crypto.randomUUID().slice(0, 10)}`,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      sessions.set(session.id, session);
      res.status(201).json({ session });
    }),
  );

  router.get(
    '/playground/sessions/:id',
    wrap((req, res) => {
      const session = sessions.get(String(req.params.id));
      if (!session) throw new SandboxStoreError(404, 'Playground session not found');
      res.json({ session });
    }),
  );

  router.delete(
    '/playground/sessions/:id',
    wrap((req, res) => {
      const id = String(req.params.id);
      activeControllers.get(id)?.abort();
      activeControllers.delete(id);
      sessions.delete(id);
      res.json({ ok: true, deletedId: id });
    }),
  );

  router.post(
    '/playground/sessions/:id/cancel',
    wrap((req, res) => {
      const id = String(req.params.id);
      const ctrl = activeControllers.get(id);
      ctrl?.abort();
      activeControllers.delete(id);
      res.json({ ok: true, cancelled: Boolean(ctrl) });
    }),
  );

  router.post(
    '/playground/sessions/:id/messages',
    wrap(async (req, res) => {
      const sessionId = String(req.params.id);
      const session = sessions.get(sessionId);
      if (!session) throw new SandboxStoreError(404, 'Playground session not found');
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content) throw new SandboxStoreError(400, '消息内容不能为空');

      // Capture immutable config snapshot BEFORE invocation (mid-run edits cannot affect this turn)
      const snapshot = store.captureExecutionSnapshot(session.agentId);
      const { apiKey } = store.resolveModelRuntimeSecret(snapshot.modelConfig.id);

      const now = new Date().toISOString();
      const userMsg: PlaygroundMessageDto = {
        id: `pg_msg_${crypto.randomUUID().slice(0, 10)}`,
        role: 'user',
        content,
        status: 'completed',
        loadedSkills: [],
        toolTraces: [],
        createdAt: now,
      };
      const assistantMsg: PlaygroundMessageDto = {
        id: `pg_msg_${crypto.randomUUID().slice(0, 10)}`,
        role: 'assistant',
        content: '',
        status: 'streaming',
        loadedSkills: snapshot.loadedSkills.map((s) => ({
          id: s.id,
          name: s.name,
          version: s.version,
        })),
        toolTraces: [],
        modelUsed: snapshot.modelConfig.model,
        snapshotId: snapshot.snapshotId,
        createdAt: now,
      };
      session.messages.push(userMsg, assistantMsg);
      session.updatedAt = now;

      const controller = new AbortController();
      activeControllers.set(sessionId, controller);

      try {
        if (!apiKey) {
          throw new Error(
            `服务端环境变量 ${snapshot.modelConfig.apiKeyEnvRef} 未配置，无法调用模型 ${snapshot.modelConfig.model}`,
          );
        }
        const history = session.messages
          .filter((m) => m.id !== assistantMsg.id)
          .map((m) => ({ role: m.role, content: m.content }));

        const result = await sdkRuntime.execute({
          config: {
            agentId: snapshot.agent.id,
            name: snapshot.agent.name,
            description: snapshot.agent.description,
            model: snapshot.modelConfig.model,
            baseUrl: snapshot.modelConfig.baseUrl,
            systemPrompt: snapshot.agent.systemPrompt,
            temperature: snapshot.modelConfig.temperature,
            maxTokens: snapshot.modelConfig.maxTokens ?? undefined,
          },
          baseUrl: snapshot.modelConfig.baseUrl,
          apiKey,
          messages: history,
          runId: session.runId,
          signal: controller.signal,
          allowedToolNames: snapshot.authorizedTools.map((t) => t.name),
          loadedSkills: snapshot.loadedSkills,
          onEvent: (ev) => {
            if (ev.type === 'delta') {
              assistantMsg.content += ev.text;
            }
          },
          onToolTrace: (trace: PlaygroundToolTraceDto) => {
            const idx = assistantMsg.toolTraces.findIndex((t) => t.callId === trace.callId);
            if (idx >= 0) assistantMsg.toolTraces[idx] = trace;
            else assistantMsg.toolTraces.push(trace);
          },
        });
        assistantMsg.content = result.content || assistantMsg.content;
        assistantMsg.status = 'completed';
      } catch (err) {
        if (controller.signal.aborted) {
          assistantMsg.status = 'cancelled';
          assistantMsg.content = assistantMsg.content || '已取消本次生成。';
        } else {
          assistantMsg.status = 'failed';
          assistantMsg.error = err instanceof Error ? err.message : String(err);
        }
      } finally {
        activeControllers.delete(sessionId);
        session.updatedAt = new Date().toISOString();
      }

      res.json({ session, userMessage: userMsg, assistantMessage: assistantMsg });
    }),
  );

  return router;
}
