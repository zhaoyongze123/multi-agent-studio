import { Module, type DynamicModule } from '@nestjs/common';
import type pg from 'pg';
import { A2AAgentAdapter } from './adapters/a2a-agent.adapter.js';
import { WorkbenchAgentAdapter } from './adapters/workbench-agent.adapter.js';
import type { StudioDb } from './db/client.js';
import { AgentsController } from './modules/agents.controller.js';
import { HumanTasksController } from './modules/human-tasks.controller.js';
import { RunsController } from './modules/runs.controller.js';
import { STUDIO_DB, STUDIO_PG_POOL } from './modules/studio.tokens.js';
import { WorkflowsController } from './modules/workflows.controller.js';
import { EventStoreService } from './runtime/event-store.service.js';
import { SessionManagerService } from './runtime/session-manager.service.js';

@Module({})
export class AppModule {
  static register(options: {
    db: StudioDb;
    pool: pg.Pool;
    a2aBaseUrl?: string;
  }): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        WorkflowsController,
        RunsController,
        HumanTasksController,
        AgentsController,
      ],
      providers: [
        { provide: STUDIO_DB, useValue: options.db },
        { provide: STUDIO_PG_POOL, useValue: options.pool },
        {
          provide: EventStoreService,
          useFactory: (db: StudioDb) => new EventStoreService(db),
          inject: [STUDIO_DB],
        },
        {
          provide: SessionManagerService,
          useFactory: (db: StudioDb) => new SessionManagerService(db),
          inject: [STUDIO_DB],
        },
        {
          provide: A2AAgentAdapter,
          useFactory: () => new A2AAgentAdapter(options.a2aBaseUrl),
        },
        WorkbenchAgentAdapter,
      ],
      exports: [EventStoreService, SessionManagerService, A2AAgentAdapter],
    };
  }
}
