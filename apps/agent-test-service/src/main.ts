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
} from './agents.js';
import {
  IsolatedMockSystems,
  createMockSystemsRouter,
} from './mock-systems.js';

export function createTestAgentApp(port: number): express.Express {
  const app = express();
  const baseUrl = `http://127.0.0.1:${port}`;
  const mockSystems = new IsolatedMockSystems();

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'agent-test-service', agents: TEST_AGENT_PROFILES.length });
  });

  app.use('/mock-systems', createMockSystemsRouter(mockSystems));

  app.get('/agents', (_req, res) => {
    res.json({
      agents: TEST_AGENT_PROFILES.map((p) => ({
        agentId: p.id,
        name: p.name,
        description: p.description,
        cardUrl: `${baseUrl}/agents/${p.id}/.well-known/agent-card.json`,
        baseUrl: `${baseUrl}/agents/${p.id}`,
      })),
    });
  });

  for (const profile of TEST_AGENT_PROFILES) {
    const card = buildAgentCard(profile, baseUrl);
    const requestHandler = new DefaultRequestHandler(
      card,
      new InMemoryTaskStore(),
      new CustomerBusinessAgentExecutor(profile.id, baseUrl),
    );

    const router = express.Router();
    router.use(
      '/.well-known/agent-card.json',
      agentCardHandler({
        agentCardProvider: requestHandler,
      }),
    );
    router.use(
      jsonRpcHandler({
        requestHandler,
        userBuilder: UserBuilder.noAuthentication,
      }),
    );

    app.use(`/agents/${profile.id}`, router);
  }

  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.A2A_TEST_SERVICE_PORT ?? process.env.PORT ?? 4100);
  const app = createTestAgentApp(port);
  app.listen(port, '127.0.0.1', () => {
    console.log(`[agent-test-service] listening on http://127.0.0.1:${port}`);
  });
}
