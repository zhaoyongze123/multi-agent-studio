import { DBOS } from '@dbos-inc/dbos-sdk';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  buildStandardWorkflowLifecycleTools,
  compileWorkflowToToolDefinition,
  validateWorkflowToolArgs,
  type ConversationRunDigest,
  type ConversationToolDefinition,
} from '@studio/agent-protocol';
import type { ApplicationConfigSnapshot, RunSnapshot } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import {
  applicationCapabilities,
  applications,
  attachments,
  executionSnapshots,
  humanTasks,
  workflowRuns,
  workflows,
  workflowVersions,
} from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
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
    @Optional() private readonly eventStore?: EventStoreService,
  ) {}

  async resolveApplicationCapabilities(applicationId: string): Promise<BoundWorkflowCapability[]> {
    const [app] = await this.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId))
      .limit(1);
    if (!app) return [];

    const storedConfig = (app.configJson ?? {}) as {
      publishedConfigSnapshot?: ApplicationConfigSnapshot | null;
    };
    const snapshot = storedConfig.publishedConfigSnapshot ?? null;

    const workflowBindings: Array<{
      workflowId: string;
      preferredVersionId?: string | null;
      toolAlias?: string;
      toolDescription?: string;
    }> = [];

    if (snapshot) {
      // 正式运行只消费发布快照：工作流集合、锁定版本与工具配置均以发布版本为准
      const boundIds =
        snapshot.boundWorkflowIds?.length > 0 ? snapshot.boundWorkflowIds : [snapshot.workflowId];
      for (const wfId of boundIds) {
        const toolCfg = snapshot.workflowToolConfigs?.[wfId];
        workflowBindings.push({
          workflowId: wfId,
          preferredVersionId: wfId === snapshot.workflowId ? snapshot.publishedVersionId : null,
          toolAlias: toolCfg?.toolAlias ?? undefined,
          toolDescription: toolCfg?.toolDescription ?? undefined,
        });
      }
    } else {
      // 兼容历史未生成快照的数据：回退到当前应用记录与能力绑定表
      const capRows = await this.db
        .select()
        .from(applicationCapabilities)
        .where(
          and(
            eq(applicationCapabilities.applicationId, applicationId),
            eq(applicationCapabilities.capabilityType, 'workflow'),
          ),
        );

      workflowBindings.push({
        workflowId: app.workflowId,
        preferredVersionId: app.publishedVersionId,
      });

      for (const cap of capRows) {
        if (!workflowBindings.some((b) => b.workflowId === cap.targetId)) {
          workflowBindings.push({
            workflowId: cap.targetId,
            toolAlias: cap.toolAlias ?? undefined,
            toolDescription: cap.toolDescription ?? undefined,
          });
        }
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
      input: await this.enrichConversationAttachments(
        params.conversationId,
        validation.normalizedArgs,
      ),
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

  /**
   * 将会话附件引用解析为带真实内容的附件载荷，随工作流输入传给 Agent 工作区。
   * 仅允许读取当前会话下的附件，避免跨会话越权引用。
   */
  private async enrichConversationAttachments(
    conversationId: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const rawAttachments = args.attachments;
    if (!Array.isArray(rawAttachments) || rawAttachments.length === 0) return args;
    // 主 Agent 可能传入附件 ID 字符串数组，也可能传入完整引用对象，统一归一化为引用对象
    const refs = rawAttachments
      .map((item) => {
        if (typeof item === 'string' && item.trim()) return { id: item.trim() };
        if (item && typeof item === 'object') return item as Record<string, unknown>;
        return null;
      })
      .filter((item): item is Record<string, unknown> => item !== null);
    const ids = refs
      .map((ref) => (typeof ref.id === 'string' ? ref.id : ''))
      .filter(Boolean);
    if (ids.length === 0) return args;

    const rows = await this.db
      .select()
      .from(attachments)
      .where(
        and(eq(attachments.conversationId, conversationId), inArray(attachments.id, ids)),
      );
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      ...args,
      attachments: refs.map((ref) => {
        const row = typeof ref.id === 'string' ? byId.get(ref.id) : undefined;
        if (!row) return ref;
        return {
          ...ref,
          attachmentId: row.id,
          name: row.name,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          ...(row.contentBase64 ? { contentBase64: row.contentBase64 } : { content: row.contentText }),
        };
      }),
    };
  }

  /** 工具层对象级授权：按调用者身份校验 Run 归属，越权与不存在统一返回不可访问 */
  private async canAccessRun(runId: string, actor?: RequestActor): Promise<boolean> {
    try {
      await this.runsService.assertRunAccess(runId, actor);
      return true;
    } catch {
      return false;
    }
  }

  async executeStandardLifecycleTool(
    toolName: string,
    args: Record<string, unknown>,
    actor?: RequestActor,
  ): Promise<{ result: Record<string, unknown>; runId?: string } | null> {
    const runId = typeof args.runId === 'string' ? args.runId : '';

    if (toolName === 'get_workflow_status' || toolName === 'get_workflow_result') {
      if (!runId) return { result: { error: 'runId is required' } };
      if (!(await this.canAccessRun(runId, actor))) {
        return { result: { error: `Run ${runId} not found or access denied` } };
      }
      if (!this.eventStore) return { result: { error: 'EventStoreService unavailable' } };
      const snap = await this.eventStore.getSnapshot(runId);
      return {
        result: snap
          ? {
              runId: snap.runId,
              status: snap.status,
              output: snap.output,
              error: snap.error,
            }
          : { error: `Run ${runId} not found` },
      };
    }

    if (toolName === 'get_workflow_node_detail') {
      if (!runId) return { result: { error: 'runId is required' } };
      if (!(await this.canAccessRun(runId, actor))) {
        return { result: { error: `Run ${runId} not found or access denied` } };
      }
      if (!this.eventStore) return { result: { error: 'EventStoreService unavailable' } };
      const snap = await this.eventStore.getSnapshot(runId);
      if (!snap) return { result: { error: `Run ${runId} not found` } };
      const nodes = Object.values(snap.nodes).map((n) => {
        const lastAttempt = n.attempts[n.attempts.length - 1];
        const outSummary = (lastAttempt?.output as Record<string, unknown> | undefined)?.summary;
        return {
          nodeId: n.nodeId,
          label: n.nodeId,
          attempt: lastAttempt?.attempt ?? 1,
          status: n.status,
          summary: typeof outSummary === 'string' ? outSummary : lastAttempt?.error,
        };
      });
      return { result: { runId, status: snap.status, nodes } };
    }

    if (toolName === 'cancel_workflow') {
      if (!runId) return { result: { error: 'runId is required' } };
      const cancelled = await this.runsService.cancelWorkflowRun(runId, actor);
      return { result: cancelled };
    }

    if (toolName === 'provide_human_input') {
      const taskId = typeof args.taskId === 'string' ? args.taskId : '';
      if (!taskId) return { result: { error: 'taskId is required' } };
      // 先确认任务所属 Run 对当前调用者可见，再抢占任务，避免越权提交审批结果
      const [taskRow] = await this.db
        .select()
        .from(humanTasks)
        .where(eq(humanTasks.id, taskId))
        .limit(1);
      if (!taskRow || !(await this.canAccessRun(taskRow.runId, actor))) {
        return { result: { error: `HumanTask ${taskId} not found or access denied` } };
      }
      const [claimed] = await this.db
        .update(humanTasks)
        .set({ status: 'resolving' })
        .where(and(eq(humanTasks.id, taskId), eq(humanTasks.status, 'pending')))
        .returning();
      if (!claimed) {
        return { result: { error: `HumanTask ${taskId} not found or already resolved` } };
      }
      const [runRow] = await this.db
        .select()
        .from(workflowRuns)
        .where(eq(workflowRuns.id, claimed.runId))
        .limit(1);
      if (!runRow?.dbosWorkflowId) {
        await this.db
          .update(humanTasks)
          .set({ status: 'pending' })
          .where(eq(humanTasks.id, taskId));
        return { result: { error: `DBOS workflow for run ${claimed.runId} not found` } };
      }
      const approved = Boolean(args.approved ?? true);
      const response = {
        approved,
        comment: typeof args.comment === 'string' ? args.comment : '',
      };
      await DBOS.send(
        runRow.dbosWorkflowId,
        response,
        claimed.resumeTopic,
        `resolve:${taskId}`,
      );
      await this.db
        .update(humanTasks)
        .set({ status: 'resolved', responseJson: response, resolvedAt: new Date() })
        .where(eq(humanTasks.id, taskId));
      return { result: { ok: true, taskId, approved } };
    }

    return null;
  }
}
