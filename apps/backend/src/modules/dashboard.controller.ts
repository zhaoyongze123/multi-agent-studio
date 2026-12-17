import { Controller, ForbiddenException, Get, Header } from '@nestjs/common';
import { RequireRoles } from '../common/roles.decorator.js';
import { DashboardService } from './dashboard.service.js';

@Controller('api/dashboard')
@RequireRoles('designer', 'operator', 'admin')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getSnapshot() {
    // The existing identity header is not a verified object-level ACL.
    // Do not expose a workspace-wide read model in production until the
    // Workbench identity and resource authorization contract is implemented.
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Dashboard authorization is not configured');
    }
    return this.dashboard.getSnapshot();
  }
}
