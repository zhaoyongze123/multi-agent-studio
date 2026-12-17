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
import { and, desc, eq } from 'drizzle-orm';
import type { Response } from 'express';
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
  async cancelRun(@Param('runId') runId: string) {
    return this.runsService.cancelWorkflowRun(runId);
  }

  @Get('runs')
  async listRuns() {
    const rows = await this.db
      .select()
      .from(workflowRuns)
      .orderBy(desc(workflowRuns.startedAt))
      .limit(50);
    return { runs: rows };
  }

  @Get('runs/:runId/snapshot')
  async getSnapshot(@Param('runId') runId: string) {
    const [run] = await this.db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.id, runId))
      .limit(1);
    if (!run) throw new NotFoundException(`Run ${runId} not found`);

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
  async getArtifacts(@Param('runId') runId: string) {
    const rows = await this.db.select().from(artifacts).where(eq(artifacts.runId, runId));
    return { artifacts: rows };
  }

  @Get('runs/:runId/artifacts/:artifactId/download')
  async downloadArtifact(
    @Param('runId') runId: string,
    @Param('artifactId') artifactId: string,
    @Res() res: Response,
  ) {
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
    @Query('afterSeq') afterSeqRaw?: string,
  ) {
    const afterSeq = Number(afterSeqRaw ?? 0) || 0;
    const events = await this.eventStore.getEventsAfter(runId, afterSeq);
    return { events };
  }

  @Get('runs/:runId/events')
  async streamEvents(
    @Param('runId') runId: string,
    @Query('afterSeq') afterSeqRaw: string | undefined,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Res() res: Response,
  ) {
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
