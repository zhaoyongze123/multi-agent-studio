import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { eq } from 'drizzle-orm';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import type { StudioDb } from '../db/client.js';
import { workflowRuns, workflows, workflowVersions } from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
import { executeStudioWorkflow } from '../runtime/workflow-interpreter.js';
import { STUDIO_DB } from './studio.tokens.js';

export interface StartWorkflowRunParams {
  workflowId: string;
  versionId?: string;
  input?: Record<string, unknown>;
  triggerSource?: 'studio' | 'portal' | 'api';
  applicationId?: string | null;
  conversationId?: string | null;
}

@Injectable()
export class RunsService {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly eventStore: EventStoreService,
  ) {}

  async startWorkflowRun(params: StartWorkflowRunParams) {
    const [wf] = await this.db
      .select()
      .from(workflows)
      .where(eq(workflows.id, params.workflowId))
      .limit(1);
    if (!wf) throw new NotFoundException(`Workflow ${params.workflowId} not found`);

    const targetVersionId = params.versionId ?? wf.publishedVersionId;
    if (!targetVersionId) {
      throw new BadRequestException('Workflow has no published version yet');
    }

    const [version] = await this.db
      .select()
      .from(workflowVersions)
      .where(eq(workflowVersions.id, targetVersionId))
      .limit(1);
    if (!version) throw new NotFoundException(`Version ${targetVersionId} not found`);

    const runId = `run_${crypto.randomUUID().slice(0, 12)}`;
    const dbosWorkflowId = `dbos_${runId}`;
    const input = params.input ?? { requirement: '支持多智能体研发与业务验收协作' };

    await this.db.insert(workflowRuns).values({
      id: runId,
      workflowId: params.workflowId,
      workflowVersionId: targetVersionId,
      applicationId: params.applicationId ?? null,
      conversationId: params.conversationId ?? null,
      dbosWorkflowId,
      status: 'pending',
      triggerSource: params.triggerSource ?? 'studio',
      inputJson: input,
      latestSeq: 0,
    });

    await this.eventStore.initSnapshot(runId, params.workflowId, targetVersionId);

    const dsl = version.dslJson as WorkflowDSL;
    await DBOS.startWorkflow(executeStudioWorkflow, { workflowID: dbosWorkflowId })({
      runId,
      workflowId: params.workflowId,
      workflowVersionId: targetVersionId,
      dsl,
      input,
    });

    return { runId, dbosWorkflowId, workflowVersionId: targetVersionId };
  }

  async cancelWorkflowRun(runId: string) {
    const [run] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .limit(1);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }

    if (
      run.status === 'completed' ||
      run.status === 'failed' ||
      run.status === 'cancelled'
    ) {
      throw new ConflictException(`Run ${runId} is already in terminal state (${run.status})`);
    }

    if (run.dbosWorkflowId) {
      await DBOS.cancelWorkflow(run.dbosWorkflowId).catch(() => undefined);
    }

    await this.db
      .update(workflowRuns)
      .set({ status: 'cancelled', finishedAt: new Date() })
      .where(eq(workflowRuns.id, runId));

    await this.eventStore.appendEvent({
      runId,
      type: 'workflow.cancelled',
      payload: { reason: '用户主动取消任务' },
    });

    return { ok: true, runId, status: 'cancelled' as const };
  }
}
