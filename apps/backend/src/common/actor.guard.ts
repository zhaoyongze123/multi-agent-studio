import {
  createParamDecorator,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

export interface RequestActor {
  userId: string;
  mode: 'workbench' | 'dev';
}

export interface RequestWithActor extends Request {
  actor?: RequestActor;
}

@Injectable()
export class ActorGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithActor>();
    if (req.path === '/api/health') {
      req.actor = { userId: 'healthcheck', mode: 'dev' };
      return true;
    }

    const headerUserId = req.headers['x-workbench-user-id'];
    const workbenchUserId =
      typeof headerUserId === 'string' && headerUserId.trim().length > 0
        ? headerUserId.trim()
        : undefined;

    if (process.env.NODE_ENV === 'production') {
      if (!workbenchUserId) {
        throw new UnauthorizedException('Missing verified x-workbench-user-id header');
      }
      req.actor = { userId: workbenchUserId, mode: 'workbench' };
      return true;
    }

    req.actor = {
      userId: workbenchUserId ?? 'local-dev-user',
      mode: workbenchUserId ? 'workbench' : 'dev',
    };
    return true;
  }
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestActor => {
    const req = ctx.switchToHttp().getRequest<RequestWithActor>();
    return req.actor ?? { userId: 'local-dev-user', mode: 'dev' };
  },
);
