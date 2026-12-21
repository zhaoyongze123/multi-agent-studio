import crypto from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import {
  CreateApplicationRequestSchema,
  UpdateApplicationRequestSchema,
  type ApplicationDto,
} from '@studio/contracts';
import { ALL_PRESET_APP_SEEDS } from '@studio/workflow-dsl';
import type { StudioDb } from '../db/client.js';
import { applications, workflows, workflowVersions } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

function toApplicationDto(row: typeof applications.$inferSelect): ApplicationDto {
  const status = row.status as ApplicationDto['status'];
  return {
    id: row.id,
    name: row.name,
    summary: '',
    description: row.description,
    icon: row.icon ?? null,
    avatar: null,
    category: '通用助手',
    tags: [],
    workflowId: row.workflowId,
    publishedVersionId: row.publishedVersionId ?? null,
    welcomeMessage: '',
    suggestedPrompts: [],
    visibility: 'all',
    allowedRoles: [],
    status,
    currentVersion: 1,
    publishedAppVersion: status === 'published' ? 1 : null,
    hasUnpublishedChanges: status === 'draft',
    publishedConfigSnapshot: null,
    versions: [],
    ownerId: row.ownerId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ApplicationsService implements OnModuleInit {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  async onModuleInit(): Promise<void> {
    await this.seedDefaultApplication();
  }

  async seedDefaultApplication(): Promise<void> {
    for (const preset of ALL_PRESET_APP_SEEDS) {
      const wf = preset.workflow;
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

      await this.db
        .insert(applications)
        .values({
          id: preset.appId,
          name: preset.name,
          description: preset.description,
          icon: preset.icon,
          workflowId: wf.workflowId,
          publishedVersionId: preset.versionId,
          status: 'published',
          ownerId: 'system',
        })
        .onConflictDoNothing();
    }
  }

  async list(status?: string): Promise<ApplicationDto[]> {
    const rows = status
      ? await this.db
          .select()
          .from(applications)
          .where(eq(applications.status, status))
          .orderBy(desc(applications.updatedAt))
      : await this.db.select().from(applications).orderBy(desc(applications.updatedAt));
    return rows.map(toApplicationDto);
  }

  async getById(id: string): Promise<ApplicationDto> {
    const [row] = await this.db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .limit(1);
    if (!row) throw new NotFoundException(`Application ${id} not found`);
    return toApplicationDto(row);
  }

  async create(rawBody: unknown, ownerId = 'system'): Promise<ApplicationDto> {
    const parsed = CreateApplicationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const data = parsed.data;
    const [wf] = await this.db
      .select()
      .from(workflows)
      .where(eq(workflows.id, data.workflowId))
      .limit(1);
    if (!wf) {
      throw new NotFoundException(`Workflow ${data.workflowId} not found`);
    }

    const id = data.id ?? `app_${crypto.randomUUID().slice(0, 12)}`;
    const publishedVersionId = data.publishedVersionId ?? wf.publishedVersionId ?? null;

    const [inserted] = await this.db
      .insert(applications)
      .values({
        id,
        name: data.name,
        description: data.description,
        icon: data.icon ?? null,
        workflowId: data.workflowId,
        publishedVersionId,
        status: data.status,
        ownerId,
      })
      .returning();

    return toApplicationDto(inserted!);
  }

  async update(id: string, rawBody: unknown): Promise<ApplicationDto> {
    const parsed = UpdateApplicationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const existing = await this.getById(id);
    const data = parsed.data;

    if (data.workflowId && data.workflowId !== existing.workflowId) {
      const [wf] = await this.db
        .select()
        .from(workflows)
        .where(eq(workflows.id, data.workflowId))
        .limit(1);
      if (!wf) {
        throw new NotFoundException(`Workflow ${data.workflowId} not found`);
      }
    }

    const [updated] = await this.db
      .update(applications)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.icon !== undefined ? { icon: data.icon } : {}),
        ...(data.workflowId !== undefined ? { workflowId: data.workflowId } : {}),
        ...(data.publishedVersionId !== undefined
          ? { publishedVersionId: data.publishedVersionId }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id))
      .returning();

    return toApplicationDto(updated!);
  }
}
