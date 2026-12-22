import type { CreateUserRequest, UpdateUserRequest, UserDto } from '@studio/contracts';
import { studioApi } from '@/lib/api';

/** 用户与权限资源接口薄封装：统一复用 studioApi，不新增第二套请求客户端 */
export const usersApi = {
  list: (): Promise<{ users: UserDto[] }> => studioApi.listUsers(),
  create: (payload: CreateUserRequest): Promise<UserDto> => studioApi.createUser(payload),
  update: (id: string, payload: UpdateUserRequest): Promise<UserDto> =>
    studioApi.updateUser(id, payload),
};
