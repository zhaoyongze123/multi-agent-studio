import crypto from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  OnModuleInit,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { and, desc, eq, gt, ne, sql } from 'drizzle-orm';
import {
  ALL_PRESET_APP_SEEDS,
  WorkflowDSLSchema,
  validateWorkflow,
} from '@studio/workflow-dsl';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
import type { StudioDb } from '../db/client.js';
import { applications, workflowRuns, workflows, workflowVersions } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

@Controller('api/workflows')
export class WorkflowsController implements OnModuleInit {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  async onModuleInit(): Promise<void> {
    await this.seedPresetIfEmpty();
  }

  private async seedPresetIfEmpty(): Promise<void> {
    // Clean up legacy PoC preset if it exists from initial Phase 0 test
    await this.db
      .delete(workflows)
      .where(eq(workflows.id, 'wf_dev_qa_acceptance'))
      .catch(() => undefined);

    for (const preset of ALL_PRESET_APP_SEEDS) {
      const wf = preset.workflow;
      const [existing] = await this.db
        .select()
        .from(workflows)
        .where(eq(workflows.id, wf.workflowId))
        .limit(1);

      if (existing) continue;

      await this.db
        .insert(workflows)
        .values({
          id: wf.workflowId,
          name: wf.meta.name,
          description: wf.meta.description ?? '',
          category: wf.meta.category ?? '通用协作',
          status: 'published',
          draftDsl: wf,
          publishedVersionId: preset.versionId,
        })
        .onConflictDoNothing();

      await this.db
        .insert(workflowVersions)
        .values({
          id: preset.versionId,
          workflowId: wf.workflowId,
          versionNumber: 1,
          dslJson: wf,
          publishedBy: 'system',
        })
        .onConflictDoNothing();
    }
  }

  @Get()
  async list(@Query('summary') summary?: string) {
    if (summary === 'true') {
      const rows = await this.db
        .select({
          id: workflows.id,
          name: workflows.name,
          description: workflows.description,
          category: workflows.category,
          status: workflows.status,
          publishedVersionId: workflows.publishedVersionId,
          createdAt: workflows.createdAt,
          updatedAt: workflows.updatedAt,
          publishedVersionNumber: workflowVersions.versionNumber,
        })
        .from(workflows)
        .leftJoin(workflowVersions, eq(workflows.publishedVersionId, workflowVersions.id))
        .orderBy(desc(workflows.updatedAt));

      return {
        workflows: rows.map((r) => ({
          ...r,
          publishedVersionNumber: r.publishedVersionNumber ?? null,
        })),
      };
    }

    const rows = await this.db
      .select({
        workflow: workflows,
        publishedDsl: workflowVersions.dslJson,
        publishedVersionNumber: workflowVersions.versionNumber,
      })
      .from(workflows)
      .leftJoin(workflowVersions, eq(workflows.publishedVersionId, workflowVersions.id))
      .orderBy(desc(workflows.updatedAt));

    return {
      workflows: rows.map((r) => ({
        ...r.workflow,
        publishedDsl: r.publishedDsl ?? null,
        publishedVersionNumber: r.publishedVersionNumber ?? null,
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    const [row] = await this.db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
    if (!row) throw new NotFoundException(`Workflow ${id} not found`);

    const [versions, publishedRows] = await Promise.all([
      this.db
        .select({
          id: workflowVersions.id,
          workflowId: workflowVersions.workflowId,
          versionNumber: workflowVersions.versionNumber,
          publishedBy: workflowVersions.publishedBy,
          createdAt: workflowVersions.createdAt,
        })
        .from(workflowVersions)
        .where(and(eq(workflowVersions.workflowId, id), gt(workflowVersions.versionNumber, 0)))
        .orderBy(desc(workflowVersions.versionNumber)),
      row.publishedVersionId
        ? this.db
            .select({
              dslJson: workflowVersions.dslJson,
              versionNumber: workflowVersions.versionNumber,
            })
            .from(workflowVersions)
            .where(eq(workflowVersions.id, row.publishedVersionId))
            .limit(1)
        : Promise.resolve([]),
    ]);

    const publishedVer = publishedRows[0];
    return {
      workflow: {
        ...row,
        publishedDsl: publishedVer?.dslJson ?? null,
        publishedVersionNumber: publishedVer?.versionNumber ?? null,
      },
      versions,
    };
  }

  @Post()
  @RequireRoles('designer', 'admin')
  async create(@Body() body: { dsl: unknown }) {
    const parsed = WorkflowDSLSchema.safeParse(body.dsl);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const dsl = parsed.data;
    await this.db.insert(workflows).values({
      id: dsl.workflowId,
      name: dsl.meta.name,
      description: dsl.meta.description ?? '',
      category: dsl.meta.category ?? '通用',
      status: 'draft',
      draftDsl: dsl,
    });
    return { workflowId: dsl.workflowId };
  }

  @Put(':id')
  @RequireRoles('designer', 'admin')
  async update(@Param('id') id: string, @Body() body: { dsl: unknown }) {
    const parsed = WorkflowDSLSchema.safeParse(body.dsl);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const dsl = parsed.data;
    const [existing] = await this.db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
    if (!existing) throw new NotFoundException(`Workflow ${id} not found`);

    await this.db
      .update(workflows)
      .set({
        name: dsl.meta.name,
        description: dsl.meta.description ?? '',
        category: dsl.meta.category ?? '通用',
        draftDsl: dsl,
        updatedAt: new Date(),
      })
      .where(eq(workflows.id, id));

    const validation = validateWorkflow(dsl);
    return { ok: true, validation };
  }

  @Post(':id/validate')
  async validate(@Body() body: { dsl: unknown }) {
    const parsed = WorkflowDSLSchema.safeParse(body.dsl);
    if (!parsed.success) {
      return {
        valid: false,
        issues: parsed.error.issues.map((i) => ({
          severity: 'error' as const,
          code: 'SCHEMA_ERROR',
          message: `${i.path.join('.')}: ${i.message}`,
        })),
      };
    }
    return validateWorkflow(parsed.data);
  }

  @Post(':id/publish')
  @RequireRoles('designer', 'admin')
  async publish(@Param('id') id: string, @CurrentActor() actor: RequestActor) {
    return this.db.transaction(async (tx) => {
      const [wf] = await tx.select().from(workflows).where(eq(workflows.id, id)).limit(1);
      if (!wf) throw new NotFoundException(`Workflow ${id} not found`);

      const parsed = WorkflowDSLSchema.safeParse(wf.draftDsl);
      if (!parsed.success) {
        throw new BadRequestException('Draft DSL is invalid');
      }
      const validation = validateWorkflow(parsed.data);
      if (!validation.valid) {
        throw new BadRequestException({
          message: 'Workflow validation failed',
          issues: validation.issues,
        });
      }

      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${id}))`);

      const [maxPubRow] = await tx
        .select({
          maxNum: sql<number>`COALESCE(MAX(${workflowVersions.versionNumber}), 0)`,
        })
        .from(workflowVersions)
        .where(and(eq(workflowVersions.workflowId, id), gt(workflowVersions.versionNumber, 0)));

      const nextVersionNumber = Number(maxPubRow?.maxNum ?? 0) + 1;
      const versionId = `ver_${crypto.randomUUID().slice(0, 12)}`;

      await tx.insert(workflowVersions).values({
        id: versionId,
        workflowId: id,
        versionNumber: nextVersionNumber,
        dslJson: parsed.data,
        publishedBy: actor.userId,
      });

      await tx
        .update(workflows)
        .set({
          status: 'published',
          publishedVersionId: versionId,
          updatedAt: new Date(),
        })
        .where(eq(workflows.id, id));

      return { versionId, versionNumber: nextVersionNumber };
    });
  }

  @Post(':id/archive')
  @RequireRoles('designer', 'admin')
  async archive(@Param('id') id: string) {
    const [wf] = await this.db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
    if (!wf) throw new NotFoundException(`Workflow ${id} not found`);

    await this.db
      .update(workflows)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(workflows.id, id));
    return { ok: true, status: 'archived' };
  }

  @Post(':id/restore')
  @RequireRoles('designer', 'admin')
  async restore(@Param('id') id: string) {
    const [wf] = await this.db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
    if (!wf) throw new NotFoundException(`Workflow ${id} not found`);

    const nextStatus = wf.publishedVersionId ? 'published' : 'draft';
    await this.db
      .update(workflows)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(workflows.id, id));
    return { ok: true, status: nextStatus };
  }

  @Delete(':id')
  @RequireRoles('designer', 'admin')
  async remove(@Param('id') id: string) {
    const [wf] = await this.db.select().from(workflows).where(eq(workflows.id, id)).limit(1);
    if (!wf) throw new NotFoundException(`Workflow ${id} not found`);

    if (wf.status === 'published') {
      throw new ConflictException('已发布流程禁止直接删除，请先归档下线');
    }

    const [appRef] = await this.db
      .select({ id: applications.id })
      .from(applications)
      .where(eq(applications.workflowId, id))
      .limit(1);
    if (appRef) {
      throw new ConflictException('该流程已被业务应用引用，请先解绑或删除关联应用');
    }

    const [runRef] = await this.db
      .select({ id: workflowRuns.id })
      .from(workflowRuns)
      .where(
        and(eq(workflowRuns.workflowId, id), ne(workflowRuns.triggerSource, 'studio_test')),
      )
      .limit(1);
    if (runRef) {
      throw new ConflictException('该流程存在历史执行记录，请使用归档下线以保留审计数据');
    }

    await this.db.delete(workflowRuns).where(eq(workflowRuns.workflowId, id));
    await this.db.delete(workflows).where(eq(workflows.id, id));
    return { ok: true, deletedId: id };
  }
}
