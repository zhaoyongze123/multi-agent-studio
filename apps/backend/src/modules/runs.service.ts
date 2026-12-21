import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { validateWorkflowToolArgs } from '@studio/agent-protocol';
import { WorkflowDSLSchema, validateWorkflow, type WorkflowDSL } from '@studio/workflow-dsl';
import { A2AAgentAdapter } from '../adapters/a2a-agent.adapter.js';
import { resolveAgentProviderMode } from '../adapters/provider-config.js';
import { WorkbenchAgentAdapter } from '../adapters/workbench-agent.adapter.js';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import { conversations, humanTasks, workflowRuns, workflows, workflowVersions } from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
import { getRuntimeBridge } from '../runtime/runtime-bridge.js';
import { executeStudioWorkflow } from '../runtime/workflow-interpreter.js';
import { STUDIO_DB } from './studio.tokens.js';

export interface StartWorkflowRunParams {
  workflowId: string;
  versionId?: string;
  input?: Record<string, unknown>;
  triggerSource?: 'studio' | 'studio_test' | 'portal' | 'api';
  applicationId?: string | null;
  conversationId?: string | null;
  triggeredByMessageId?: string | null;
}

export interface StartDraftTestRunParams {
  workflowId: string;
  dsl: unknown;
  input?: Record<string, unknown>;
}

@Injectable()
export class RunsService {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly eventStore: EventStoreService,
    private readonly agentAdapter: A2AAgentAdapter,
    private readonly workbenchAgentAdapter: WorkbenchAgentAdapter,
  ) {}

  async assertRunAccess(runId: string, actor?: RequestActor) {
    const [run] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .limit(1);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (!actor || actor.role !== 'end_user') {
      return run;
    }
    if (run.triggerSource === 'studio_test' || !run.conversationId) {
      throw new ForbiddenException('无权访问设计器测试或内部运行实例');
    }
    const [conv] = await this.db
      .select()
      .from(conversations)
      .where(eq(conversations.id, run.conversationId))
      .limit(1);
    if (!conv || conv.createdBy !== actor.userId) {
      throw new ForbiddenException('无权访问其他用户的会话运行实例');
    }
    return run;
  }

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
    if (version.workflowId !== params.workflowId) {
      throw new BadRequestException(
        `Version ${targetVersionId} does not belong to workflow ${params.workflowId}`,
      );
    }
    if (version.versionNumber <= 0) {
      throw new BadRequestException(
        `Draft test version ${targetVersionId} cannot be used for production runs`,
      );
    }

    const runId = `run_${crypto.randomUUID().slice(0, 12)}`;
    const dbosWorkflowId = `dbos_${runId}`;
    const dsl = version.dslJson as WorkflowDSL;
    // 所有运行入口统一按工作流输入定义执行必填、类型与默认值校验，不注入业务默认任务
    const validation = validateWorkflowToolArgs(dsl, params.input ?? {});
    if (!validation.ok) {
      throw new BadRequestException({
        message: '工作流输入校验失败：缺少必填参数或参数类型不正确',
        missingFields: validation.missingFields,
        invalidFields: validation.invalidFields,
      });
    }
    const input = validation.normalizedArgs;

    await this.db.insert(workflowRuns).values({
      id: runId,
      workflowId: params.workflowId,
      workflowVersionId: targetVersionId,
      applicationId: params.applicationId ?? null,
      conversationId: params.conversationId ?? null,
      triggeredByMessageId: params.triggeredByMessageId ?? null,
      dbosWorkflowId,
      status: 'pending',
      triggerSource: params.triggerSource ?? 'studio',
      inputJson: input,
      latestSeq: 0,
    });

    await this.eventStore.initSnapshot(runId, params.workflowId, targetVersionId);

    await DBOS.startWorkflow(executeStudioWorkflow, { workflowID: dbosWorkflowId })({
      runId,
      workflowId: params.workflowId,
      workflowVersionId: targetVersionId,
      dsl,
      input,
    });

    return { runId, dbosWorkflowId, workflowVersionId: targetVersionId };
  }

  /**
   * 设计器草稿直测运行：
   * - 校验并固化草稿 DSL 快照（负数 versionNumber），不影响已发布版本或应用可见性
   * - 复用 DBOS、EventStore、SSE 与 RunSnapshot
   */
  async startDraftTestRun(params: StartDraftTestRunParams) {
    const [wf] = await this.db
      .select()
      .from(workflows)
      .where(eq(workflows.id, params.workflowId))
      .limit(1);
    if (!wf) throw new NotFoundException(`Workflow ${params.workflowId} not found`);

    const parsed = WorkflowDSLSchema.safeParse(params.dsl);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid Workflow DSL for test run',
        issues: parsed.error.issues,
      });
    }
    if (parsed.data.workflowId !== params.workflowId) {
      throw new BadRequestException(
        `DSL workflowId (${parsed.data.workflowId}) does not match route workflowId (${params.workflowId})`,
      );
    }
    const validation = validateWorkflow(parsed.data);
    if (!validation.valid) {
      throw new BadRequestException({
        message: '草稿校验未通过，请先修复校验错误后再测试',
        validation,
      });
    }

    const testVersionId = `ver_test_${crypto.randomUUID().slice(0, 12)}`;
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${params.workflowId}))`);
      const [minVerRow] = await tx
        .select({
          minNum: sql<number>`COALESCE(MIN(${workflowVersions.versionNumber}), 0)`,
        })
        .from(workflowVersions)
        .where(eq(workflowVersions.workflowId, params.workflowId));
      const currentMin = Number(minVerRow?.minNum ?? 0);
      const testVersionNumber = currentMin < 0 ? currentMin - 1 : -1;
      await tx.insert(workflowVersions).values({
        id: testVersionId,
        workflowId: params.workflowId,
        versionNumber: testVersionNumber,
        dslJson: parsed.data,
      });
    });

    const runId = `run_${crypto.randomUUID().slice(0, 12)}`;
    const dbosWorkflowId = `dbos_${runId}`;
    const inputValidation = validateWorkflowToolArgs(parsed.data, params.input ?? {});
    if (!inputValidation.ok) {
      throw new BadRequestException({
        message: '草稿测试输入校验失败：缺少必填参数或参数类型不正确',
        missingFields: inputValidation.missingFields,
        invalidFields: inputValidation.invalidFields,
      });
    }
    const input = inputValidation.normalizedArgs;

    await this.db.insert(workflowRuns).values({
      id: runId,
      workflowId: params.workflowId,
      workflowVersionId: testVersionId,
      applicationId: null,
      conversationId: null,
      dbosWorkflowId,
      status: 'pending',
      triggerSource: 'studio_test',
      inputJson: input,
      latestSeq: 0,
    });

    await this.eventStore.initSnapshot(runId, params.workflowId, testVersionId);

    await DBOS.startWorkflow(executeStudioWorkflow, { workflowID: dbosWorkflowId })({
      runId,
      workflowId: params.workflowId,
      workflowVersionId: testVersionId,
      dsl: parsed.data,
      input,
    });

    return { runId, dbosWorkflowId, workflowVersionId: testVersionId };
  }

  async cancelWorkflowRun(runId: string, actor?: RequestActor) {
    await this.assertRunAccess(runId, actor);

    const [cancellingRun] = await this.db
      .update(workflowRuns)
      .set({ status: 'cancelling' })
      .where(
        and(
          eq(workflowRuns.id, runId),
          inArray(workflowRuns.status, ['pending', 'running', 'waiting_human']),
        ),
      )
      .returning();

    if (!cancellingRun) {
      const [current] = await this.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, runId))
        .limit(1);
      if (!current) {
        throw new NotFoundException(`Run ${runId} not found`);
      }
      throw new ConflictException(`Run ${runId} is already in state (${current.status})`);
    }

    await this.eventStore.appendEvent({
      runId,
      type: 'workflow.cancelling',
      payload: { reason: '正在取消运行任务' },
    });

    try {
      const activeAdapter =
        resolveAgentProviderMode() === 'workbench'
          ? this.workbenchAgentAdapter
          : this.agentAdapter;
      await activeAdapter.cancelRunTasks(runId);

      if (cancellingRun.dbosWorkflowId) {
        await DBOS.cancelWorkflow(cancellingRun.dbosWorkflowId);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const [failedRow] = await this.db
        .update(workflowRuns)
        .set({ status: 'cancel_failed', error: errorMsg })
        .where(and(eq(workflowRuns.id, runId), eq(workflowRuns.status, 'cancelling')))
        .returning();
      if (failedRow) {
        await this.eventStore.appendEvent({
          runId,
          type: 'workflow.cancel_failed',
          payload: { error: errorMsg },
        });
      }
      throw err;
    }

    const [cancelledRow] = await this.db
      .update(workflowRuns)
      .set({ status: 'cancelled', finishedAt: new Date() })
      .where(and(eq(workflowRuns.id, runId), eq(workflowRuns.status, 'cancelling')))
      .returning();

    if (!cancelledRow) {
      const [current] = await this.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, runId))
        .limit(1);
      throw new ConflictException(
        `Run ${runId} transitioned to (${current?.status ?? 'unknown'}) before cancellation completed`,
      );
    }

    await this.db
      .update(humanTasks)
      .set({ status: 'expired', resolvedAt: new Date() })
      .where(
        and(
          eq(humanTasks.runId, runId),
          inArray(humanTasks.status, ['pending', 'resolving']),
        ),
      );

    await this.eventStore.appendEvent({
      runId,
      type: 'workflow.cancelled',
      payload: { reason: '用户主动取消任务' },
    });

    if (cancelledRow.conversationId) {
      try {
        await getRuntimeBridge().onConversationWakeup?.({
          runId,
          eventType: 'workflow.cancelled',
          wakeupKey: `conv-wakeup:${runId}:cancelled`,
        });
      } catch {
        // Non-blocking: cancellation succeeded even if wakeup summary fails
      }
    }

    return { ok: true, runId, status: 'cancelled' as const };
  }
}
