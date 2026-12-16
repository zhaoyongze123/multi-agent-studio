import type pg from 'pg';
import type { AgentAdapter } from '@studio/agent-protocol';
import type { StudioDb } from '../db/client.js';
import type { EventStoreService } from './event-store.service.js';
import type { SessionManagerService } from './session-manager.service.js';

export interface RuntimeServices {
  db: StudioDb;
  pool: pg.Pool;
  eventStore: EventStoreService;
  sessionManager: SessionManagerService;
  agentAdapter: AgentAdapter;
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
