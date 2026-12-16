import crypto from 'node:crypto';
import express from 'express';

export interface OutboundLineItem {
  sku: string;
  name: string;
  shippedQty: number;
  billedQty: number;
  unitPrice: number;
}

export interface OutboundBatchState {
  batchId: string;
  runId: string;
  dataRevision: number;
  updatedAt: string;
  items: OutboundLineItem[];
}

export interface ApprovalRecord {
  approvalId: string;
  idempotencyKey: string;
  batchId: string;
  runId: string;
  applicant: string;
  dataRevision: number;
  summary: string;
  status: 'SUBMITTED';
  createdAt: string;
}

export class IsolatedMockSystems {
  private readonly outboundBatches = new Map<string, OutboundBatchState>();
  private readonly approvalsByKey = new Map<string, ApprovalRecord>();
  private readonly approvalList: ApprovalRecord[] = [];

  private key(runId: string, batchId: string): string {
    return `${runId}:${batchId}`;
  }

  getBatch(runId: string, batchId: string): OutboundBatchState {
    const k = this.key(runId, batchId);
    const existing = this.outboundBatches.get(k);
    if (existing) return existing;

    const initial: OutboundBatchState =
      batchId === 'BATCH-MAX-LOOP'
        ? {
            batchId,
            runId,
            dataRevision: 1,
            updatedAt: new Date().toISOString(),
            items: [
              { sku: 'SKU-X01', name: '工业传感器 Pro', shippedQty: 100, billedQty: 80, unitPrice: 120 },
              { sku: 'SKU-X02', name: '控制器网关', shippedQty: 100, billedQty: 100, unitPrice: 240 },
            ],
          }
        : {
            batchId,
            runId,
            dataRevision: 1,
            updatedAt: new Date().toISOString(),
            items: [
              { sku: 'SKU-A01', name: '标准包装箱', shippedQty: 200, billedQty: 200, unitPrice: 50 },
              { sku: 'SKU-A02', name: '冷链温控模块', shippedQty: 120, billedQty: 100, unitPrice: 80 },
            ],
          };

    this.outboundBatches.set(k, initial);
    return initial;
  }

  syncBatch(runId: string, batchId: string): OutboundBatchState {
    const curr = this.getBatch(runId, batchId);
    const nextRevision = curr.dataRevision + 1;

    const updatedItems =
      batchId === 'BATCH-MAX-LOOP'
        ? curr.items.map((item) =>
            item.sku === 'SKU-X01'
              ? { ...item, billedQty: Math.min(item.shippedQty - 10, item.billedQty + 5) }
              : item,
          )
        : curr.items.map((item) => ({ ...item, billedQty: item.shippedQty }));

    const nextState: OutboundBatchState = {
      batchId,
      runId,
      dataRevision: nextRevision,
      updatedAt: new Date().toISOString(),
      items: updatedItems,
    };
    this.outboundBatches.set(this.key(runId, batchId), nextState);
    return nextState;
  }

  createApproval(input: {
    idempotencyKey: string;
    batchId: string;
    runId: string;
    applicant: string;
    dataRevision: number;
    summary: string;
  }): { record: ApprovalRecord; idempotentReused: boolean } {
    const existing = this.approvalsByKey.get(input.idempotencyKey);
    if (existing) {
      return { record: existing, idempotentReused: true };
    }

    const record: ApprovalRecord = {
      approvalId: `APR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      idempotencyKey: input.idempotencyKey,
      batchId: input.batchId,
      runId: input.runId,
      applicant: input.applicant,
      dataRevision: input.dataRevision,
      summary: input.summary,
      status: 'SUBMITTED',
      createdAt: new Date().toISOString(),
    };

    this.approvalsByKey.set(input.idempotencyKey, record);
    this.approvalList.push(record);
    return { record, idempotentReused: false };
  }

  listApprovals(): ApprovalRecord[] {
    return this.approvalList;
  }
}

export function createMockSystemsRouter(systems: IsolatedMockSystems): express.Router {
  const router = express.Router();
  router.use(express.json());

  router.get('/outbound/batches/:batchId', (req, res) => {
    const runId = typeof req.query.runId === 'string' && req.query.runId ? req.query.runId : 'default';
    const state = systems.getBatch(runId, req.params.batchId);
    res.json(state);
  });

  router.post('/outbound/batches/:batchId/sync', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const runId = typeof body.runId === 'string' && body.runId ? body.runId : 'default';
    const state = systems.syncBatch(runId, req.params.batchId);
    res.json(state);
  });

  router.post('/approvals', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey
        ? body.idempotencyKey
        : crypto.randomUUID();
    const result = systems.createApproval({
      idempotencyKey,
      batchId: String(body.batchId ?? 'BATCH-UNKNOWN'),
      runId: String(body.runId ?? 'unknown'),
      applicant: String(body.applicant ?? 'system'),
      dataRevision: Number(body.dataRevision ?? 1),
      summary: String(body.summary ?? ''),
    });
    res.status(result.idempotentReused ? 200 : 201).json({
      ...result.record,
      idempotentReused: result.idempotentReused,
    });
  });

  router.get('/approvals', (_req, res) => {
    res.json({ approvals: systems.listApprovals() });
  });

  return router;
}
