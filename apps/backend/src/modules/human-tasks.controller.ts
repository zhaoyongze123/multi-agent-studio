import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { and, desc, eq, ne } from 'drizzle-orm';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import { humanTasks, workflowRuns } from '../db/schema.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';

@Controller('api/human-tasks')
export class HumanTasksController {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly runsService: RunsService,
  ) {}

  @Get()
  async list(
    @Query('runId') runId: string | undefined,
    @Query('status') statusFilter: string | undefined,
    @Query('summary') summary: string | undefined,
    @CurrentActor() actor: RequestActor,
  ) {
    const isSummary = summary === 'true';

    if (runId) {
      await this.runsService.assertRunAccess(runId, actor);
      const condition = statusFilter
        ? and(eq(humanTasks.runId, runId), eq(humanTasks.status, statusFilter))
        : eq(humanTasks.runId, runId);

      if (isSummary) {
        const rows = await this.db
          .select({
            id: humanTasks.id,
            runId: humanTasks.runId,
            nodeId: humanTasks.nodeId,
            nodeLabel: humanTasks.nodeLabel,
            attempt: humanTasks.attempt,
            status: humanTasks.status,
            createdAt: humanTasks.createdAt,
            resolvedAt: humanTasks.resolvedAt,
          })
          .from(humanTasks)
          .where(condition)
          .orderBy(desc(humanTasks.createdAt))
          .limit(50);
        return {
          tasks: rows.map((r) => ({
            taskId: r.id,
            runId: r.runId,
            nodeId: r.nodeId,
            nodeLabel: r.nodeLabel,
            attempt: r.attempt,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
            resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : undefined,
          })),
        };
      }

      const rows = await this.db
        .select()
        .from(humanTasks)
        .where(condition)
        .orderBy(desc(humanTasks.createdAt))
        .limit(50);
      return {
        tasks: rows.map((r) => ({
          taskId: r.id,
          runId: r.runId,
          nodeId: r.nodeId,
          nodeLabel: r.nodeLabel,
          attempt: r.attempt,
          status: r.status,
          prompt: r.prompt,
          formSchema: r.formSchema,
          context: r.contextJson,
          response: r.responseJson ?? undefined,
          createdAt: r.createdAt.toISOString(),
          resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : undefined,
        })),
      };
    }

    if (actor.role === 'end_user') {
      throw new ForbiddenException('end_user 无权查看全局人工待办列表');
    }

    const globalCondition = statusFilter
      ? and(ne(workflowRuns.triggerSource, 'studio_test'), eq(humanTasks.status, statusFilter))
      : ne(workflowRuns.triggerSource, 'studio_test');

    if (isSummary) {
      const rows = await this.db
        .select({
          id: humanTasks.id,
          runId: humanTasks.runId,
          nodeId: humanTasks.nodeId,
          nodeLabel: humanTasks.nodeLabel,
          attempt: humanTasks.attempt,
          status: humanTasks.status,
          createdAt: humanTasks.createdAt,
          resolvedAt: humanTasks.resolvedAt,
        })
        .from(humanTasks)
        .innerJoin(workflowRuns, eq(humanTasks.runId, workflowRuns.id))
        .where(globalCondition)
        .orderBy(desc(humanTasks.createdAt))
        .limit(50);
      return {
        tasks: rows.map((r) => ({
          taskId: r.id,
          runId: r.runId,
          nodeId: r.nodeId,
          nodeLabel: r.nodeLabel,
          attempt: r.attempt,
          status: r.status,
          createdAt: r.createdAt.toISOString(),
          resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : undefined,
        })),
      };
    }

    const rows = await this.db
      .select({ task: humanTasks })
      .from(humanTasks)
      .innerJoin(workflowRuns, eq(humanTasks.runId, workflowRuns.id))
      .where(globalCondition)
      .orderBy(desc(humanTasks.createdAt))
      .limit(50);
    return {
      tasks: rows.map(({ task: r }) => ({
        taskId: r.id,
        runId: r.runId,
        nodeId: r.nodeId,
        nodeLabel: r.nodeLabel,
        attempt: r.attempt,
        status: r.status,
        prompt: r.prompt,
        formSchema: r.formSchema,
        context: r.contextJson,
        response: r.responseJson ?? undefined,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : undefined,
      })),
    };
  }

  @Post(':taskId/resolve')
  async resolve(
    @Param('taskId') taskId: string,
    @Body() body: { response: Record<string, unknown> },
    @CurrentActor() actor: RequestActor,
  ) {
    const [existingTask] = await this.db
      .select()
      .from(humanTasks)
      .where(eq(humanTasks.id, taskId))
      .limit(1);
    if (!existingTask) {
      throw new NotFoundException(`HumanTask ${taskId} not found`);
    }
    await this.runsService.assertRunAccess(existingTask.runId, actor);

    // Atomic claim to prevent concurrent double-submission
    const [claimed] = await this.db
      .update(humanTasks)
      .set({ status: 'resolving' })
      .where(and(eq(humanTasks.id, taskId), eq(humanTasks.status, 'pending')))
      .returning();

    if (!claimed) {
      const [existing] = await this.db
        .select()
        .from(humanTasks)
        .where(eq(humanTasks.id, taskId))
        .limit(1);
      if (!existing) {
        throw new NotFoundException(`HumanTask ${taskId} not found`);
      }
      throw new ConflictException(`HumanTask ${taskId} is already ${existing.status}`);
    }

    const [run] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, claimed.runId))
      .limit(1);

    if (!run || !run.dbosWorkflowId) {
      await this.db
        .update(humanTasks)
        .set({ status: 'pending' })
        .where(and(eq(humanTasks.id, taskId), eq(humanTasks.status, 'resolving')));
      throw new NotFoundException(`DBOS workflow for run ${claimed.runId} not found`);
    }

    const response = body.response ?? {};

    try {
      await DBOS.send(
        run.dbosWorkflowId,
        response,
        claimed.resumeTopic,
        `resolve:${taskId}`,
      );
    } catch (err) {
      // Roll back claim so operator can safely retry if signal delivery failed
      await this.db
        .update(humanTasks)
        .set({ status: 'pending' })
        .where(and(eq(humanTasks.id, taskId), eq(humanTasks.status, 'resolving')));
      throw err;
    }

    await this.db
      .update(humanTasks)
      .set({
        status: 'resolved',
        responseJson: response,
        resolvedAt: new Date(),
      })
      .where(and(eq(humanTasks.id, taskId), eq(humanTasks.status, 'resolving')));

    return { ok: true, taskId, runId: claimed.runId };
  }
}
