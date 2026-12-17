import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@studio/contracts';

export const REQUIRED_ROLES_KEY = 'required_roles';

export const RequireRoles = (...roles: UserRole[]) =>
  SetMetadata(REQUIRED_ROLES_KEY, roles);
