import {
  createParamDecorator,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { UserRoleSchema, type UserRole, type UserStatus } from '@studio/contracts';
import type { StudioDb } from '../db/client.js';
import { users } from '../db/schema.js';
import { STUDIO_DB } from '../modules/studio.tokens.js';
import { REQUIRED_ROLES_KEY } from './roles.decorator.js';

export interface RequestActor {
  userId: string;
  displayName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  mode: 'workbench' | 'dev';
}

export interface RequestWithActor extends Request {
  actor?: RequestActor;
}

@Injectable()
export class ActorGuard implements CanActivate {
  constructor(
    @Inject(STUDIO_DB) private readonly db: StudioDb,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithActor>();
    if (req.path === '/api/health' || req.path.startsWith('/api/workbench-actions/')) {
      req.actor = {
        userId: req.path === '/api/health' ? 'healthcheck' : 'workbench-gateway',
        displayName: req.path === '/api/health' ? 'Healthcheck' : 'Workbench Gateway',
        email: '',
        role: 'admin',
        status: 'active',
        mode: req.path === '/api/health' ? 'dev' : 'workbench',
      };
      return true;
    }

    const headerUserId = req.headers['x-workbench-user-id'];
    const workbenchUserId =
      typeof headerUserId === 'string' && headerUserId.trim().length > 0
        ? headerUserId.trim()
        : undefined;

    const isProd = process.env.NODE_ENV === 'production';
    if (isProd && !workbenchUserId) {
      throw new UnauthorizedException('Missing verified x-workbench-user-id header');
    }

    const userId = workbenchUserId ?? 'local-dev-user';
    const [dbUser] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (dbUser && dbUser.status === 'disabled') {
      throw new ForbiddenException('Account is disabled');
    }

    const fallbackRole: UserRole =
      !isProd && userId === 'local-dev-user' ? 'admin' : 'end_user';
    let role: UserRole = dbUser
      ? UserRoleSchema.catch('end_user').parse(dbUser.role)
      : fallbackRole;

    if (!isProd) {
      const devRoleHeader = req.headers['x-dev-role'];
      if (typeof devRoleHeader === 'string' && devRoleHeader.trim().length > 0) {
        const parsed = UserRoleSchema.safeParse(devRoleHeader.trim());
        if (parsed.success) {
          role = parsed.data;
        }
      }
    }

    const actor: RequestActor = {
      userId,
      displayName: dbUser?.displayName ?? (userId === 'local-dev-user' ? '系统管理员' : userId),
      email: dbUser?.email ?? '',
      role,
      status: (dbUser?.status as UserStatus | undefined) ?? 'active',
      mode: workbenchUserId ? 'workbench' : 'dev',
    };
    req.actor = actor;

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      REQUIRED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(actor.role)) {
      throw new ForbiddenException('Insufficient role permissions');
    }

    return true;
  }
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestActor => {
    const req = ctx.switchToHttp().getRequest<RequestWithActor>();
    return (
      req.actor ?? {
        userId: 'local-dev-user',
        displayName: '系统管理员',
        email: '',
        role: 'admin',
        status: 'active',
        mode: 'dev',
      }
    );
  },
);
