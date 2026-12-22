import path from 'node:path';
import { pathToFileURL } from 'node:url';
import 'reflect-metadata';
import express from 'express';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { A2AAgentAdapter } from './adapters/a2a-agent.adapter.js';
import { resolveAgentProviderMode } from './adapters/provider-config.js';
import { WorkbenchAgentAdapter } from './adapters/workbench-agent.adapter.js';
import { createBackendCompressionMiddleware } from './common/compression.middleware.js';
import { ensureSchema } from './db/bootstrap.js';
import { createDbPool, createDrizzle } from './db/client.js';
import { ConversationsService } from './modules/conversations.service.js';
import {
  NativeAgentProvider,
  NativeArtifactService,
  NativeSandboxManager,
} from './runtime/agent/native/index.js';
import { EventStoreService } from './runtime/event-store.service.js';
import { registerRuntimeBridge } from './runtime/runtime-bridge.js';
import { SessionManagerService } from './runtime/session-manager.service.js';
import './runtime/workflow-interpreter.js';

export interface BackendHandle {
  app: INestApplication;
  port: number;
  close: () => Promise<void>;
}

export async function startBackend(options?: {
  port?: number;
  databaseUrl?: string;
  systemDatabaseUrl?: string;
  a2aBaseUrl?: string;
}): Promise<BackendHandle> {
  const port = options?.port ?? Number(process.env.PORT ?? 3100);
  const databaseUrl =
    options?.databaseUrl ??
    process.env.DATABASE_URL ??
    'postgres://postgres:postgres@127.0.0.1:5432/multi_agent_studio';
  const systemDatabaseUrl =
    options?.systemDatabaseUrl ??
    process.env.DBOS_SYSTEM_DATABASE_URL ??
    'postgres://postgres:postgres@127.0.0.1:5432/multi_agent_studio_dbos';

  const pool = createDbPool(databaseUrl);
  // Advisory session locks span remote I/O. Never let those long-held
  // connections exhaust the pool needed for event writes and snapshots.
  const sessionLockPool = createDbPool(databaseUrl);
  await ensureSchema(pool);
  const db = createDrizzle(pool);

  const app = await NestFactory.create(
    AppModule.register({
      db,
      pool,
      sessionLockPool,
      a2aBaseUrl: options?.a2aBaseUrl,
    }),
    { cors: true },
  );

  app.use(express.json({ limit: '15mb' }));
  app.use(createBackendCompressionMiddleware());
  await app.init();

  registerRuntimeBridge({
    db,
    pool,
    eventStore: app.get(EventStoreService),
    sessionManager: app.get(SessionManagerService),
    agentAdapter:
      resolveAgentProviderMode() === 'workbench'
        ? app.get(WorkbenchAgentAdapter)
        : process.env.NATIVE_AGENT_RUNTIME === 'true' &&
            process.env.DISABLE_LLM_BUSINESS_AGENTS !== 'true' &&
            !options?.a2aBaseUrl
          ? app.get(NativeAgentProvider)
          : app.get(A2AAgentAdapter),
    nativeArtifactService: app.get(NativeArtifactService),
    nativeSandboxManager: app.get(NativeSandboxManager),
    onConversationWakeup: (payload) =>
      app.get(ConversationsService).handleWorkflowWakeup(payload),
  });

  DBOS.setConfig({
    name: 'multi-agent-studio',
    systemDatabaseUrl,
    systemDatabasePoolSize: 20,
  });
  await DBOS.launch();

  await app.listen(port, '127.0.0.1');

  return {
    app,
    port,
    close: async () => {
      await DBOS.shutdown();
      await app.close();
      await sessionLockPool.end();
      await pool.end();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  startBackend()
    .then(({ port }) => {
      console.log(`[backend] listening on http://127.0.0.1:${port}`);
    })
    .catch((err) => {
      console.error('[backend] failed to start', err);
      process.exit(1);
    });
}
