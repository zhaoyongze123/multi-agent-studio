import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { desc, eq } from 'drizzle-orm';
import type { StudioDb } from '../db/client.js';
import { humanTasks, workflowRuns } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

@Controller('api/human-tasks')
export class HumanTasksController {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  @Get()
  async list(@Query('runId') runId?: string) {
    const baseQuery = this.db.select().from(humanTasks);
    const rows = await (runId
      ? baseQuery.where(eq(humanTasks.runId, runId))
      : baseQuery
    )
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

  @Post(':taskId/resolve')
  async resolve(
    @Param('taskId') taskId: string,
    @Body() body: { response: Record<string, unknown> },
  ) {
    const [task] = await this.db
      .select()
      .from(humanTasks)
      .where(eq(humanTasks.id, taskId))
      .limit(1);

    if (!task) throw new NotFoundException(`HumanTask ${taskId} not found`);
    if (task.status !== 'pending') {
      throw new BadRequestException(`HumanTask ${taskId} is already ${task.status}`);
    }

    const [run] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, task.runId))
      .limit(1);
    if (!run || !run.dbosWorkflowId) {
      throw new NotFoundException(`DBOS workflow for run ${task.runId} not found`);
    }

    const response = body.response ?? { approved: true };

    await this.db
      .update(humanTasks)
      .set({
        status: 'resolved',
        responseJson: response,
        resolvedAt: new Date(),
      })
      .where(eq(humanTasks.id, taskId));

    await DBOS.send(run.dbosWorkflowId, response, task.resumeTopic, `resolve:${taskId}`);

    return { ok: true, taskId, runId: task.runId };
  }
}
