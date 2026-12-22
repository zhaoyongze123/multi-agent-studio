import { UsersActionDialog } from './UsersActionDialog';

/**
 * 用户资源对话框组合入口。
 * 后端当前仅提供创建/更新用户能力，未提供删除接口，因此不渲染删除确认弹窗。
 */
export function UsersDialogs() {
  return <UsersActionDialog />;
}
