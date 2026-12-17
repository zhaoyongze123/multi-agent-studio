import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentActor, type RequestActor } from '../common/actor.guard.js';
import { RequireRoles } from '../common/roles.decorator.js';
import { UsersService } from './users.service.js';

@Controller('api')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  getMe(@CurrentActor() actor: RequestActor) {
    return this.usersService.getCurrentUser(actor);
  }

  @Get('admin/users')
  @RequireRoles('admin')
  async listUsers() {
    const users = await this.usersService.list();
    return { users };
  }

  @Post('admin/users')
  @RequireRoles('admin')
  async createUser(@Body() body: unknown) {
    return this.usersService.create(body);
  }

  @Patch('admin/users/:id')
  @RequireRoles('admin')
  async updateUser(@Param('id') id: string, @Body() body: unknown) {
    return this.usersService.update(id, body);
  }
}
