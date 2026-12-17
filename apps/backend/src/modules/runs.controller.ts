import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { and, desc, eq, ne } from 'drizzle-orm';
import type { Response } from 'express';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import {
  artifacts,
  nodeExecutions,
  workflowRuns,
  workflowVersions,
} from '../db/schema.js';
import { EventStoreService } from '../runtime/event-store.service.js';
import { RunsService } from './runs.service.js';
import { STUDIO_DB } from './studio.tokens.js';

@Controller('api')
export class RunsController {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly eventStore: EventStoreService,
    private readonly runsService: RunsService,
  ) {}

  @Post('workflows/:id/runs')
  @RequireRoles('designer', 'admin')
  async startRun(
    @Param('id') workflowId: string,
    @Body() body: { input?: Record<string, unknown>; versionId?: string },
  ) {
    return this.runsService.startWorkflowRun({
      workflowId,
      versionId: body.versionId,
      input: body.input,
      triggerSource: 'studio',
    });
  }

  @Post('workflows/:id/test-runs')
  @RequireRoles('designer', 'admin')
  async startDraftTestRun(
    @Param('id') workflowId: string,
    @Body() body: { dsl: unknown; input?: Record<string, unknown> },
  ) {
    return this.runsService.startDraftTestRun({
      workflowId,
      dsl: body.dsl,
      input: body.input,
    });
  }

  @Post('runs/:runId/cancel')
  async cancelRun(@Param('runId') runId: string, @CurrentActor() actor: RequestActor) {
    return this.runsService.cancelWorkflowRun(runId, actor);
  }

  @Get('runs')
  @RequireRoles('designer', 'operator', 'admin')
  async listRuns(
    @Query('includeTest') includeTest: string | undefined,
    @CurrentActor() actor: RequestActor,
  ) {
    const canSeeTest =
      includeTest === 'true' && (actor.role === 'designer' || actor.role === 'admin');
    const rows = await this.db
      .select()
      .from(workflowRuns)
      .where(canSeeTest ? undefined : ne(workflowRuns.triggerSource, 'studio_test'))
      .orderBy(desc(workflowRuns.startedAt))
      .limit(50);
    return { runs: rows };
  }

  @Get('runs/:runId/snapshot')
  async getSnapshot(@Param('runId') runId: string, @CurrentActor() actor: RequestActor) {
    const run = await this.runsService.assertRunAccess(runId, actor);

    const [version] = await this.db
      .select()
      .from(workflowVersions)
      .where(eq(workflowVersions.id, run.workflowVersionId))
      .limit(1);

    const snapshot = await this.eventStore.getSnapshot(runId);
    const execs = await this.db
      .select()
      .from(nodeExecutions)
      .where(eq(nodeExecutions.runId, runId));

    return {
      run,
      dsl: version?.dslJson ?? null,
      snapshot,
      nodeExecutions: execs,
    };
  }

  @Get('runs/:runId/artifacts')
  async getArtifacts(@Param('runId') runId: string, @CurrentActor() actor: RequestActor) {
    await this.runsService.assertRunAccess(runId, actor);
    const rows = await this.db.select().from(artifacts).where(eq(artifacts.runId, runId));
    return { artifacts: rows };
  }

  @Get('runs/:runId/artifacts/:artifactId/download')
  async downloadArtifact(
    @Param('runId') runId: string,
    @Param('artifactId') artifactId: string,
    @CurrentActor() actor: RequestActor,
    @Res() res: Response,
  ) {
    await this.runsService.assertRunAccess(runId, actor);
    const [row] = await this.db
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.id, artifactId), eq(artifacts.runId, runId)))
      .limit(1);

    if (!row) {
      throw new NotFoundException(`Artifact ${artifactId} for run ${runId} not found`);
    }

    res.setHeader('Content-Type', row.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(row.contentText);
  }

  @Get('runs/:runId/events/history')
  async getEventsHistory(
    @Param('runId') runId: string,
    @Query('afterSeq') afterSeqRaw: string | undefined,
    @CurrentActor() actor: RequestActor,
  ) {
    await this.runsService.assertRunAccess(runId, actor);
    const afterSeq = Number(afterSeqRaw ?? 0) || 0;
    const events = await this.eventStore.getEventsAfter(runId, afterSeq);
    return { events };
  }

  @Get('runs/:runId/events')
  async streamEvents(
    @Param('runId') runId: string,
    @Query('afterSeq') afterSeqRaw: string | undefined,
    @Headers('last-event-id') lastEventId: string | undefined,
    @CurrentActor() actor: RequestActor,
    @Res() res: Response,
  ) {
    await this.runsService.assertRunAccess(runId, actor);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const startAfter = Math.max(
      Number(afterSeqRaw ?? 0) || 0,
      Number(lastEventId ?? 0) || 0,
    );

    const sendSse = (seq: number, data: unknown) => {
      res.write(`id: ${seq}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Subscribe BEFORE querying backlog so no events are missed in the gap
    let lastSentSeq = startAfter;
    let draining = true;
    const buffered: Array<Parameters<Parameters<EventStoreService['subscribe']>[1]>[0]> = [];

    const unsubscribe = this.eventStore.subscribe(runId, (ev) => {
      if (draining) {
        buffered.push(ev);
        return;
      }
      if (ev.seq <= lastSentSeq) return;
      lastSentSeq = ev.seq;
      sendSse(ev.seq, ev);
    });

    const backlog = await this.eventStore.getEventsAfter(runId, startAfter);
    for (const ev of backlog) {
      if (ev.seq <= lastSentSeq) continue;
      sendSse(ev.seq, ev);
      lastSentSeq = ev.seq;
    }

    for (const ev of buffered) {
      if (ev.seq <= lastSentSeq) continue;
      sendSse(ev.seq, ev);
      lastSentSeq = ev.seq;
    }
    buffered.length = 0;
    draining = false;

    const heartbeat = setInterval(() => {
      res.write(`: heartbeat\n\n`);
    }, 15_000);

    res.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
}
