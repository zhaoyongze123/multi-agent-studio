import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import {
  CreateApplicationRequestSchema,
  UpdateApplicationRequestSchema,
  type ApplicationConfigSnapshot,
  type ApplicationDto,
  type ApplicationVersionDto,
  type ResourceAvatarDto,
  type WorkflowToolConfig,
} from '@studio/contracts';
import { ALL_PRESET_APP_SEEDS } from '@studio/workflow-dsl';
import type { RequestActor } from '../common/actor.guard.js';
import { assertDemoDataAllowed } from '../common/demo-data.js';
import type { StudioDb } from '../db/client.js';
import { applicationCapabilities, applications, workflows, workflowVersions } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

interface StoredApplicationConfig {
  summary?: string;
  avatar?: ResourceAvatarDto | null;
  category?: string;
  tags?: string[];
  boundWorkflowIds?: string[];
  workflowToolConfigs?: Record<string, WorkflowToolConfig>;
  welcomeMessage?: string;
  suggestedPrompts?: string[];
  visibility?: ApplicationDto['visibility'];
  allowedRoles?: string[];
  currentVersion?: number;
  publishedAppVersion?: number | null;
  hasUnpublishedChanges?: boolean;
  publishedConfigSnapshot?: ApplicationConfigSnapshot | null;
  versions?: ApplicationVersionDto[];
}

function readStoredConfig(raw: unknown): StoredApplicationConfig {
  if (!raw || typeof raw !== 'object') return {};
  return raw as StoredApplicationConfig;
}

function buildConfigSnapshot(dto: ApplicationDto): ApplicationConfigSnapshot {
  return {
    name: dto.name,
    summary: dto.summary ?? '',
    description: dto.description,
    avatar: dto.avatar ?? null,
    category: dto.category ?? '通用助手',
    tags: dto.tags ?? [],
    workflowId: dto.workflowId,
    publishedVersionId: dto.publishedVersionId ?? null,
    mainAgentId: dto.mainAgentId ?? null,
    mainAgentPrompt: dto.mainAgentPrompt ?? null,
    boundWorkflowIds: dto.boundWorkflowIds ?? [dto.workflowId],
    workflowToolConfigs: dto.workflowToolConfigs,
    welcomeMessage: dto.welcomeMessage ?? '',
    suggestedPrompts: dto.suggestedPrompts ?? [],
    visibility: dto.visibility ?? 'all',
    allowedRoles: dto.allowedRoles ?? [],
  };
}

function toApplicationDto(row: typeof applications.$inferSelect): ApplicationDto {
  const status = row.status as ApplicationDto['status'];
  const cfg = readStoredConfig(row.configJson);
  return {
    id: row.id,
    name: row.name,
    summary: cfg.summary ?? '',
    description: row.description,
    icon: row.icon ?? null,
    avatar: cfg.avatar ?? null,
    category: cfg.category ?? '通用助手',
    tags: cfg.tags ?? [],
    workflowId: row.workflowId,
    publishedVersionId: row.publishedVersionId ?? null,
    mainAgentId: row.mainAgentId ?? null,
    mainAgentPrompt: row.mainAgentPrompt ?? null,
    boundWorkflowIds: cfg.boundWorkflowIds ?? [row.workflowId],
    workflowToolConfigs: cfg.workflowToolConfigs,
    welcomeMessage: cfg.welcomeMessage ?? '',
    suggestedPrompts: cfg.suggestedPrompts ?? [],
    visibility: cfg.visibility ?? 'all',
    allowedRoles: cfg.allowedRoles ?? [],
    status,
    currentVersion: cfg.currentVersion ?? 1,
    publishedAppVersion: cfg.publishedAppVersion ?? (status === 'published' ? 1 : null),
    hasUnpublishedChanges: cfg.hasUnpublishedChanges ?? status === 'draft',
    publishedConfigSnapshot: cfg.publishedConfigSnapshot ?? null,
    versions: cfg.versions ?? [],
    ownerId: row.ownerId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class ApplicationsService {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  /**
   * 解析应用正式运行配置：已发布应用以发布快照为准，草稿或历史无快照数据回退当前记录。
   * 这样管理员修改草稿中的主 Agent、工作流绑定或工具配置不会提前影响已发布用户。
   */
  resolveRuntimeApplication(app: ApplicationDto): ApplicationDto {
    const snapshot = app.publishedConfigSnapshot;
    if (!snapshot) return app;
    return { ...app, ...snapshot, icon: app.icon };
  }

  /**
   * 显式导入演示预设（工作流 + 已发布版本 + 示例应用）。
   * 仅由初始化命令或测试显式调用；生产环境与 Workbench 正式模式一律拒绝。
   */
  async seedDemoPresets(): Promise<{ seeded: string[] }> {
    assertDemoDataAllowed();
    const seeded: string[] = [];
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

      const snapshot: ApplicationConfigSnapshot = {
        name: preset.name,
        summary: '',
        description: preset.description,
        avatar: null,
        category: '通用助手',
        tags: [],
        workflowId: wf.workflowId,
        publishedVersionId: preset.versionId,
        mainAgentId: null,
        mainAgentPrompt: null,
        boundWorkflowIds: [wf.workflowId],
        welcomeMessage: '',
        suggestedPrompts: [],
        visibility: 'all',
        allowedRoles: [],
      };
      const configJson: StoredApplicationConfig = {
        summary: '',
        avatar: null,
        category: '通用助手',
        tags: [],
        boundWorkflowIds: [wf.workflowId],
        welcomeMessage: '',
        suggestedPrompts: [],
        visibility: 'all',
        allowedRoles: [],
        currentVersion: 1,
        publishedAppVersion: 1,
        hasUnpublishedChanges: false,
        publishedConfigSnapshot: snapshot,
        versions: [],
      };

      const inserted = await this.db
        .insert(applications)
        .values({
          id: preset.appId,
          name: preset.name,
          description: preset.description,
          icon: preset.icon,
          workflowId: wf.workflowId,
          publishedVersionId: preset.versionId,
          configJson,
          status: 'published',
          ownerId: 'system',
        })
        .onConflictDoNothing()
        .returning({ id: applications.id });

      if (inserted.length > 0) {
        await this.syncWorkflowCapabilities(preset.appId, [wf.workflowId]);
        seeded.push(preset.appId);
      }
    }
    return { seeded };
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
    const boundWorkflowIds = data.boundWorkflowIds?.length
      ? Array.from(new Set([data.workflowId, ...data.boundWorkflowIds]))
      : [data.workflowId];
    const configJson: StoredApplicationConfig = {
      summary: data.summary,
      avatar: data.avatar ?? null,
      category: data.category,
      tags: data.tags,
      boundWorkflowIds,
      workflowToolConfigs: data.workflowToolConfigs,
      welcomeMessage: data.welcomeMessage,
      suggestedPrompts: data.suggestedPrompts,
      visibility: data.visibility,
      allowedRoles: data.allowedRoles,
      currentVersion: 1,
      publishedAppVersion: data.status === 'published' ? 1 : null,
      hasUnpublishedChanges: data.status !== 'published',
      publishedConfigSnapshot: null,
      versions: [],
    };

    const [inserted] = await this.db
      .insert(applications)
      .values({
        id,
        name: data.name,
        description: data.description,
        icon: data.icon ?? null,
        workflowId: data.workflowId,
        publishedVersionId,
        mainAgentId: data.mainAgentId ?? null,
        mainAgentPrompt: data.mainAgentPrompt ?? null,
        configJson,
        status: data.status,
        ownerId,
      })
      .returning();

    await this.syncWorkflowCapabilities(id, boundWorkflowIds, data.workflowToolConfigs);
    return toApplicationDto(inserted!);
  }

  private async syncWorkflowCapabilities(
    applicationId: string,
    boundWorkflowIds: string[],
    workflowToolConfigs?: Record<string, WorkflowToolConfig>,
  ): Promise<void> {
    await this.db
      .delete(applicationCapabilities)
      .where(eq(applicationCapabilities.applicationId, applicationId));
    for (const wfId of boundWorkflowIds) {
      const cfg = workflowToolConfigs?.[wfId];
      await this.db
        .insert(applicationCapabilities)
        .values({
          id: `cap_${crypto.randomUUID().slice(0, 12)}`,
          applicationId,
          capabilityType: 'workflow',
          targetId: wfId,
          toolAlias: cfg?.toolAlias?.trim() || null,
          toolDescription: cfg?.toolDescription?.trim() || null,
        })
        .onConflictDoNothing();
    }
  }

  async update(id: string, rawBody: unknown): Promise<ApplicationDto> {
    const parsed = UpdateApplicationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const existing = await this.getById(id);
    const data = parsed.data;

    const nextWorkflowId = data.workflowId ?? existing.workflowId;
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

    const boundWorkflowIds = data.boundWorkflowIds
      ? Array.from(new Set([nextWorkflowId, ...data.boundWorkflowIds]))
      : existing.boundWorkflowIds ?? [nextWorkflowId];

    const configJson: StoredApplicationConfig = {
      summary: data.summary ?? existing.summary ?? '',
      avatar: data.avatar !== undefined ? data.avatar : existing.avatar ?? null,
      category: data.category ?? existing.category ?? '通用助手',
      tags: data.tags ?? existing.tags ?? [],
      boundWorkflowIds,
      workflowToolConfigs:
        data.workflowToolConfigs !== undefined
          ? data.workflowToolConfigs
          : existing.workflowToolConfigs,
      welcomeMessage: data.welcomeMessage ?? existing.welcomeMessage ?? '',
      suggestedPrompts: data.suggestedPrompts ?? existing.suggestedPrompts ?? [],
      visibility: data.visibility ?? existing.visibility ?? 'all',
      allowedRoles: data.allowedRoles ?? existing.allowedRoles ?? [],
      currentVersion: existing.currentVersion ?? 1,
      publishedAppVersion: existing.publishedAppVersion ?? null,
      hasUnpublishedChanges: true,
      publishedConfigSnapshot: existing.publishedConfigSnapshot ?? null,
      versions: existing.versions ?? [],
    };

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
        ...(data.mainAgentId !== undefined ? { mainAgentId: data.mainAgentId } : {}),
        ...(data.mainAgentPrompt !== undefined ? { mainAgentPrompt: data.mainAgentPrompt } : {}),
        configJson,
        ...(data.status !== undefined ? { status: data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id))
      .returning();

    if (
      data.boundWorkflowIds !== undefined ||
      data.workflowId !== undefined ||
      data.workflowToolConfigs !== undefined
    ) {
      await this.syncWorkflowCapabilities(
        id,
        boundWorkflowIds,
        configJson.workflowToolConfigs,
      );
    }

    return toApplicationDto(updated!);
  }

  async publish(id: string, actor: RequestActor, rawBody?: unknown): Promise<ApplicationDto> {
    const existing = await this.getById(id);
    if (existing.status === 'archived') {
      throw new ConflictException('已归档应用不可直接发布，请先恢复');
    }
    const note =
      typeof (rawBody as { note?: string } | undefined)?.note === 'string'
        ? (rawBody as { note?: string }).note!.trim().slice(0, 300)
        : undefined;
    const nextVersion = existing.publishedAppVersion ? existing.publishedAppVersion + 1 : 1;
    const now = new Date();
    // 发布时锁定工作流版本：应用记录未显式指定时取工作流当前已发布版本
    let lockedVersionId = existing.publishedVersionId;
    if (!lockedVersionId) {
      const [wf] = await this.db
        .select({ publishedVersionId: workflows.publishedVersionId })
        .from(workflows)
        .where(eq(workflows.id, existing.workflowId))
        .limit(1);
      lockedVersionId = wf?.publishedVersionId ?? null;
    }
    const snapshot = buildConfigSnapshot({ ...existing, publishedVersionId: lockedVersionId });
    const nextVersions: ApplicationVersionDto[] = [
      {
        version: nextVersion,
        publishedAt: now.toISOString(),
        publishedBy: actor.displayName || actor.userId,
        ...(note ? { note } : {}),
        snapshot,
      },
      ...(existing.versions ?? []),
    ].slice(0, 20);

    const configJson: StoredApplicationConfig = {
      summary: existing.summary ?? '',
      avatar: existing.avatar ?? null,
      category: existing.category ?? '通用助手',
      tags: existing.tags ?? [],
      boundWorkflowIds: existing.boundWorkflowIds ?? [existing.workflowId],
      workflowToolConfigs: existing.workflowToolConfigs,
      welcomeMessage: existing.welcomeMessage ?? '',
      suggestedPrompts: existing.suggestedPrompts ?? [],
      visibility: existing.visibility ?? 'all',
      allowedRoles: existing.allowedRoles ?? [],
      currentVersion: nextVersion,
      publishedAppVersion: nextVersion,
      hasUnpublishedChanges: false,
      publishedConfigSnapshot: snapshot,
      versions: nextVersions,
    };

    const [updated] = await this.db
      .update(applications)
      .set({
        status: 'published',
        configJson,
        updatedAt: now,
      })
      .where(eq(applications.id, id))
      .returning();
    return toApplicationDto(updated!);
  }

  async disable(id: string): Promise<ApplicationDto> {
    const existing = await this.getById(id);
    if (existing.status === 'archived') {
      throw new ConflictException('已归档应用无法切换为停用状态');
    }
    const [updated] = await this.db
      .update(applications)
      .set({ status: 'disabled', updatedAt: new Date() })
      .where(eq(applications.id, id))
      .returning();
    return toApplicationDto(updated!);
  }

  async archive(id: string): Promise<ApplicationDto> {
    await this.getById(id);
    const [updated] = await this.db
      .update(applications)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(applications.id, id))
      .returning();
    return toApplicationDto(updated!);
  }

  async restore(id: string): Promise<ApplicationDto> {
    const existing = await this.getById(id);
    const nextStatus =
      existing.status === 'archived'
        ? 'draft'
        : existing.status === 'disabled'
          ? 'published'
          : existing.status;
    const [updated] = await this.db
      .update(applications)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(applications.id, id))
      .returning();
    return toApplicationDto(updated!);
  }

  async remove(id: string): Promise<{ ok: boolean; deletedId: string }> {
    const existing = await this.getById(id);
    if (existing.status === 'published') {
      throw new ConflictException('已发布的应用不可直接删除，请先停用或归档');
    }
    await this.db.delete(applications).where(eq(applications.id, id));
    return { ok: true, deletedId: id };
  }
}
