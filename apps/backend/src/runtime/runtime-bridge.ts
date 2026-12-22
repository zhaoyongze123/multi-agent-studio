import type pg from 'pg';
import type { AgentAdapter } from '@studio/agent-protocol';
import type { StudioDb } from '../db/client.js';
import type { NativeArtifactService } from './agent/native/artifact-storage.service.js';
import type { NativeSandboxManager } from './agent/native/sandbox-manager.js';
import type { EventStoreService } from './event-store.service.js';
import type { SessionManagerService } from './session-manager.service.js';

export interface ConversationWakeupPayload {
  runId: string;
  eventType: 'workflow.completed' | 'workflow.failed' | 'workflow.cancelled' | 'human_task.created';
  wakeupKey: string;
  humanTaskId?: string;
}

export interface RuntimeServices {
  db: StudioDb;
  pool: pg.Pool;
  eventStore: EventStoreService;
  sessionManager: SessionManagerService;
  agentAdapter: AgentAdapter;
  nativeArtifactService?: NativeArtifactService;
  nativeSandboxManager?: NativeSandboxManager;
  onConversationWakeup?: (payload: ConversationWakeupPayload) => Promise<void>;
}

let bridge: RuntimeServices | null = null;

export function registerRuntimeBridge(services: RuntimeServices): void {
  bridge = services;
}

export function getRuntimeBridge(): RuntimeServices {
  if (!bridge) {
    throw new Error('RuntimeBridge not initialized before DBOS workflow execution');
  }
  return bridge;
}
