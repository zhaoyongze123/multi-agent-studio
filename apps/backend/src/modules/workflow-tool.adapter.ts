import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  buildStandardWorkflowLifecycleTools,
  compileWorkflowToToolDefinition,
  validateWorkflowToolArgs,
  type ConversationRunDigest,
  type ConversationToolDefinition,
} from '@studio/agent-protocol';
import type { RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import {
  applicationCapabilities,
  applications,
  executionSnapshots,
  humanTasks,
  workflowRuns,
  workflows,
  workflowVersions,
} from '../db/schema.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';

export interface BoundWorkflowCapability {
  workflowId: string;
  workflowName: string;
  workflowDescription: string;
  versionId: string;
  dsl: WorkflowDSL;
  toolName: string;
  toolDefinition: ConversationToolDefinition;
}

const ACTIVE_RUN_STATUSES = ['pending', 'running', 'waiting_human', 'cancelling'];

@Injectable()
export class WorkflowToolAdapter {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly runsService: RunsService,
  ) {}

  async resolveApplicationCapabilities(applicationId: string): Promise<BoundWorkflowCapability[]> {
    const [app] = await this.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId))
      .limit(1);
    if (!app) return [];

    const capRows = await this.db
      .select()
      .from(applicationCapabilities)
      .where(
        and(
          eq(applicationCapabilities.applicationId, applicationId),
          eq(applicationCapabilities.capabilityType, 'workflow'),
        ),
      );

    const workflowBindings: Array<{
      workflowId: string;
      preferredVersionId?: string | null;
      toolAlias?: string;
      toolDescription?: string;
    }> = [
      {
        workflowId: app.workflowId,
        preferredVersionId: app.publishedVersionId,
      },
    ];

    for (const cap of capRows) {
      if (!workflowBindings.some((b) => b.workflowId === cap.targetId)) {
        workflowBindings.push({
          workflowId: cap.targetId,
          toolAlias: cap.toolAlias ?? undefined,
          toolDescription: cap.toolDescription ?? undefined,
        });
      }
    }

    const wfIds = workflowBindings.map((b) => b.workflowId);
    const wfRows = await this.db
      .select()
      .from(workflows)
      .where(inArray(workflows.id, wfIds));
    const wfById = new Map(wfRows.map((w) => [w.id, w]));

    const result: BoundWorkflowCapability[] = [];
    for (const binding of workflowBindings) {
      const wf = wfById.get(binding.workflowId);
      if (!wf) continue;
      const versionId = binding.preferredVersionId ?? wf.publishedVersionId;
      if (!versionId) continue;
      const [version] = await this.db
        .select()
        .from(workflowVersions)
        .where(eq(workflowVersions.id, versionId))
        .limit(1);
      if (!version) continue;
      const dsl = version.dslJson as WorkflowDSL;
      const toolDefinition = compileWorkflowToToolDefinition({
        workflowId: wf.id,
        workflowName: wf.name,
        workflowDescription: wf.description ?? '',
        dsl,
        toolAlias: binding.toolAlias,
        toolDescription: binding.toolDescription,
      });
      result.push({
        workflowId: wf.id,
        workflowName: wf.name,
        workflowDescription: wf.description ?? '',
        versionId,
        dsl,
        toolName: toolDefinition.name,
        toolDefinition,
      });
    }

    return result;
  }

  async compileToolsForApplication(applicationId: string): Promise<ConversationToolDefinition[]> {
    const caps = await this.resolveApplicationCapabilities(applicationId);
    return [...caps.map((c) => c.toolDefinition), ...buildStandardWorkflowLifecycleTools()];
  }

  async buildRunDigests(conversationId: string, limit = 5): Promise<ConversationRunDigest[]> {
    const runs = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.conversationId, conversationId))
      .orderBy(desc(workflowRuns.startedAt))
      .limit(limit);
    if (runs.length === 0) return [];

    const runIds = runs.map((r) => r.id);
    const wfIds = [...new Set(runs.map((r) => r.workflowId))];
    const [wfRows, snapRows, taskRows] = await Promise.all([
      this.db.select().from(workflows).where(inArray(workflows.id, wfIds)),
      this.db.select().from(executionSnapshots).where(inArray(executionSnapshots.runId, runIds)),
      this.db
        .select()
        .from(humanTasks)
        .where(and(inArray(humanTasks.runId, runIds), eq(humanTasks.status, 'pending'))),
    ]);

    const wfNameById = new Map(wfRows.map((w) => [w.id, w.name]));
    const snapByRunId = new Map(snapRows.map((s) => [s.runId, s.snapshotJson as RunSnapshot]));
    const tasksByRunId = new Map<string, typeof taskRows>();
    for (const task of taskRows) {
      const list = tasksByRunId.get(task.runId) ?? [];
      list.push(task);
      tasksByRunId.set(task.runId, list);
    }

    return runs.map((run) => {
      const snap = snapByRunId.get(run.id);
      const pending = (tasksByRunId.get(run.id) ?? []).map((t) => ({
        taskId: t.id,
        nodeId: t.nodeId,
        nodeLabel: t.nodeLabel,
        prompt: t.prompt,
      }));
      return {
        runId: run.id,
        workflowId: run.workflowId,
        workflowName: wfNameById.get(run.workflowId) ?? run.workflowId,
        status: snap?.status ?? run.status,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
        summaryText:
          typeof (run.outputJson as Record<string, unknown> | null)?.summary === 'string'
            ? String((run.outputJson as Record<string, unknown>).summary)
            : undefined,
        keyOutputs: (run.outputJson as Record<string, unknown> | null) ?? undefined,
        artifactNames: (snap?.artifacts ?? []).map((a) => a.name),
        pendingHumanTasks: pending,
      };
    });
  }

  async executeStartWorkflow(params: {
    applicationId: string;
    conversationId: string;
    capability: BoundWorkflowCapability;
    args: Record<string, unknown>;
    actor?: RequestActor;
  }): Promise<{ result: Record<string, unknown>; runId?: string }> {
    const validation = validateWorkflowToolArgs(params.capability.dsl, params.args);
    if (!validation.ok) {
      return {
        result: {
          status: 'missing_parameters',
          workflowId: params.capability.workflowId,
          workflowName: params.capability.workflowName,
          missingFields: validation.missingFields,
          invalidFields: validation.invalidFields,
          message: '启动工作流前需要向用户补充必填参数，请勿自行编造参数值。',
        },
      };
    }

    const active = await this.db
      .select({ id: workflowRuns.id, status: workflowRuns.status })
      .from(workflowRuns)
      .where(
        and(
          eq(workflowRuns.conversationId, params.conversationId),
          eq(workflowRuns.workflowId, params.capability.workflowId),
          inArray(workflowRuns.status, ACTIVE_RUN_STATUSES),
        ),
      )
      .limit(1);

    if (active[0]) {
      return {
        result: {
          status: 'already_running',
          activeRunId: active[0].id,
          currentStatus: active[0].status,
          message: `当前会话中「${params.capability.workflowName}」已有正在运行的实例（${active[0].id}），请等待完成或先取消后再启动新任务。`,
        },
      };
    }

    const run = await this.runsService.startWorkflowRun({
      workflowId: params.capability.workflowId,
      versionId: params.capability.versionId,
      input: validation.normalizedArgs,
      triggerSource: 'portal',
      applicationId: params.applicationId,
      conversationId: params.conversationId,
    });

    return {
      runId: run.runId,
      result: {
        status: 'accepted',
        runId: run.runId,
        workflowId: params.capability.workflowId,
        workflowName: params.capability.workflowName,
        workflowVersionId: run.workflowVersionId,
      },
    };
  }
}
