import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type pg from 'pg';
import { A2AAgentAdapter } from './adapters/a2a-agent.adapter.js';
import {
  WorkbenchExternalActionPublisher,
  WorkbenchInboundActionVerifier,
} from './adapters/workbench-action.mapper.js';
import { WorkbenchAgentAdapter } from './adapters/workbench-agent.adapter.js';
import { WorkbenchMainAgentAdapter } from './adapters/workbench-main-agent.adapter.js';
import { WorkbenchPlatformClient } from './adapters/workbench-platform.client.js';
import { ActorGuard } from './common/actor.guard.js';
import { FriendlyExceptionFilter } from './common/friendly-exception.filter.js';
import type { StudioDb } from './db/client.js';
import { AgentsController } from './modules/agents.controller.js';
import { ApplicationsController } from './modules/applications.controller.js';
import { ApplicationsService } from './modules/applications.service.js';
import { AssetsController } from './modules/assets.controller.js';
import { AttachmentService } from './modules/attachment.service.js';
import { ConversationsController } from './modules/conversations.controller.js';
import { ConversationsService } from './modules/conversations.service.js';
import { DashboardController } from './modules/dashboard.controller.js';
import { DashboardService } from './modules/dashboard.service.js';
import { DocumentParserService } from './modules/document-parser.service.js';
import { HumanTasksController } from './modules/human-tasks.controller.js';
import { ModelsController } from './modules/models.controller.js';
import { ModelsService } from './modules/models.service.js';
import { NativeArtifactsController } from './modules/native-artifacts.controller.js';
import { RunsController } from './modules/runs.controller.js';
import { RunsService } from './modules/runs.service.js';
import { SandboxController } from './modules/sandbox.controller.js';
import { SandboxService } from './modules/sandbox.service.js';
import {
  EXTERNAL_ACTION_PUBLISHER,
  INBOUND_ACTION_VERIFIER,
  STUDIO_DB,
  STUDIO_PG_POOL,
} from './modules/studio.tokens.js';
import { UsersController } from './modules/users.controller.js';
import { UsersService } from './modules/users.service.js';
import { WorkbenchActionContractService } from './modules/workbench-action-contract.service.js';
import { WorkbenchActionsController } from './modules/workbench-actions.controller.js';
import { WorkflowToolAdapter } from './modules/workflow-tool.adapter.js';
import { WorkflowsController } from './modules/workflows.controller.js';
import { AgentProviderRouter } from './runtime/agent/agent-provider.router.js';
import {
  NativeAgentFactory,
  NativeAgentProvider,
  NativeAgentRuntimeService,
  NativeArtifactService,
  NativeCapabilityAssembler,
  NativeMainAgentAdapter,
  NativeMcpConnectorRegistry,
  NativeModelAdapter,
  NativeMultiAgentOrchestrator,
  NativeSandboxManager,
  NativeSessionStateStore,
} from './runtime/agent/native/index.js';
import { EventStoreService } from './runtime/event-store.service.js';
import { SessionManagerService } from './runtime/session-manager.service.js';

@Module({})
export class AppModule {
  static register(options: {
    db: StudioDb;
    pool: pg.Pool;
    sessionLockPool: pg.Pool;
    a2aBaseUrl?: string;
  }): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        WorkflowsController,
        RunsController,
        HumanTasksController,
        AgentsController,
        SandboxController,
        DashboardController,
        ApplicationsController,
        AssetsController,
        ConversationsController,
        ModelsController,
        UsersController,
        WorkbenchActionsController,
        NativeArtifactsController,
      ],
      providers: [
        DashboardService,
        DocumentParserService,
        AttachmentService,
        ModelsService,
        RunsService,
        ApplicationsService,
        WorkflowToolAdapter,
        NativeModelAdapter,
        NativeMultiAgentOrchestrator,
        NativeAgentFactory,
        NativeArtifactService,
        NativeCapabilityAssembler,
        NativeMcpConnectorRegistry,
        NativeAgentRuntimeService,
        NativeAgentProvider,
        AgentProviderRouter,
        NativeMainAgentAdapter,
        NativeSandboxManager,
        NativeSessionStateStore,
        WorkbenchPlatformClient,
        WorkbenchAgentAdapter,
        WorkbenchMainAgentAdapter,
        WorkbenchExternalActionPublisher,
        WorkbenchInboundActionVerifier,
        {
          provide: EXTERNAL_ACTION_PUBLISHER,
          useExisting: WorkbenchExternalActionPublisher,
        },
        {
          provide: INBOUND_ACTION_VERIFIER,
          useExisting: WorkbenchInboundActionVerifier,
        },
        WorkbenchActionContractService,
        ConversationsService,
        SandboxService,
        UsersService,
        { provide: STUDIO_DB, useValue: options.db },
        { provide: STUDIO_PG_POOL, useValue: options.pool },
        {
          provide: EventStoreService,
          useFactory: (db: StudioDb) => new EventStoreService(db),
          inject: [STUDIO_DB],
        },
        {
          provide: SessionManagerService,
          useFactory: (db: StudioDb) => new SessionManagerService(db, options.sessionLockPool),
          inject: [STUDIO_DB],
        },
        {
          provide: APP_GUARD,
          useClass: ActorGuard,
        },
        {
          provide: APP_FILTER,
          useClass: FriendlyExceptionFilter,
        },
        {
          provide: A2AAgentAdapter,
          useFactory: () => new A2AAgentAdapter(options.a2aBaseUrl),
        },
      ],
      exports: [
        EventStoreService,
        SessionManagerService,
        A2AAgentAdapter,
        WorkflowToolAdapter,
        NativeModelAdapter,
        NativeMultiAgentOrchestrator,
        NativeAgentFactory,
        NativeArtifactService,
        NativeCapabilityAssembler,
        NativeMcpConnectorRegistry,
        NativeAgentRuntimeService,
        NativeAgentProvider,
        AgentProviderRouter,
        NativeMainAgentAdapter,
        NativeSandboxManager,
        NativeSessionStateStore,
        WorkbenchPlatformClient,
        WorkbenchAgentAdapter,
        WorkbenchMainAgentAdapter,
        WorkbenchExternalActionPublisher,
        WorkbenchInboundActionVerifier,
        {
          provide: EXTERNAL_ACTION_PUBLISHER,
          useExisting: WorkbenchExternalActionPublisher,
        },
        {
          provide: INBOUND_ACTION_VERIFIER,
          useExisting: WorkbenchInboundActionVerifier,
        },
        WorkbenchActionContractService,
      ],
    };
  }
}
