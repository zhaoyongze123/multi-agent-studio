import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { and, asc, eq, ne } from 'drizzle-orm';
import {
  CreateUserRequestSchema,
  UpdateUserRequestSchema,
  type CurrentUserDto,
  type UserDto,
  type UserRole,
  type UserStatus,
} from '@studio/contracts';
import type { RequestActor } from '../common/actor.guard.js';
import type { StudioDb } from '../db/client.js';
import { users } from '../db/schema.js';
import { STUDIO_DB } from './studio.tokens.js';

function toUserDto(row: typeof users.$inferSelect): UserDto {
  return {
    id: row.id,
    displayName: row.displayName,
    email: row.email,
    role: row.role as UserRole,
    status: row.status as UserStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class UsersService implements OnModuleInit {
  constructor(@Inject(STUDIO_DB) private readonly db: StudioDb) {}

  async onModuleInit(): Promise<void> {
    // 本地开发/隔离测试身份，仅非生产环境初始化；生产用户由 Workbench 委托身份提供，禁止写入演示账号。
    if (process.env.NODE_ENV === 'production') return;
    await this.db
      .insert(users)
      .values([
        {
          id: 'local-dev-user',
          displayName: '系统管理员',
          email: 'admin@studio.local',
          role: 'admin',
          status: 'active',
        },
        {
          id: 'local-end-user',
          displayName: '业务专员',
          email: 'user@studio.local',
          role: 'end_user',
          status: 'active',
        },
      ])
      .onConflictDoNothing();
  }

  getCurrentUser(actor: RequestActor): CurrentUserDto {
    const now = new Date().toISOString();
    const user: UserDto = {
      id: actor.userId,
      displayName: actor.displayName,
      email: actor.email,
      role: actor.role,
      status: actor.status,
      createdAt: now,
      updatedAt: now,
    };
    return {
      user,
      canAccessStudio: actor.role !== 'end_user',
      canManageUsers: actor.role === 'admin',
    };
  }

  async list(): Promise<UserDto[]> {
    const rows = await this.db.select().from(users).orderBy(asc(users.createdAt));
    return rows.map(toUserDto);
  }

  async create(rawBody: unknown): Promise<UserDto> {
    const parsed = CreateUserRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const [existing] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, parsed.data.id))
      .limit(1);
    if (existing) {
      throw new BadRequestException(`User ${parsed.data.id} already exists`);
    }

    const [inserted] = await this.db
      .insert(users)
      .values({
        id: parsed.data.id,
        displayName: parsed.data.displayName,
        email: parsed.data.email,
        role: parsed.data.role,
        status: parsed.data.status,
      })
      .returning();

    return toUserDto(inserted!);
  }

  async update(id: string, rawBody: unknown): Promise<UserDto> {
    const parsed = UpdateUserRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }

    const [existing] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!existing) {
      throw new NotFoundException(`User ${id} not found`);
    }

    const nextRole = parsed.data.role ?? existing.role;
    const nextStatus = parsed.data.status ?? existing.status;
    if (
      existing.role === 'admin' &&
      existing.status === 'active' &&
      (nextRole !== 'admin' || nextStatus !== 'active')
    ) {
      const otherAdmins = await this.db
        .select()
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.status, 'active'), ne(users.id, id)));
      if (otherAdmins.length === 0) {
        throw new BadRequestException('必须至少保留一名启用状态的系统管理员');
      }
    }

    const [updated] = await this.db
      .update(users)
      .set({
        ...(parsed.data.displayName !== undefined
          ? { displayName: parsed.data.displayName }
          : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    return toUserDto(updated!);
  }
}
