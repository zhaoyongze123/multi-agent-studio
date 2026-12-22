import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { UserDto } from '@studio/contracts';

export type UsersDialogType = 'create' | 'edit';

interface UsersDialogContextValue {
  open: UsersDialogType | null;
  setOpen: (open: UsersDialogType | null) => void;
  currentRow: UserDto | null;
  setCurrentRow: (row: UserDto | null) => void;
}

const UsersDialogContext = createContext<UsersDialogContextValue | null>(null);

/** 参照 shadcn-admin UsersProvider：集中管理当前行与弹窗状态，供工具栏、表格与对话框消费 */
export function UsersProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<UsersDialogType | null>(null);
  const [currentRow, setCurrentRow] = useState<UserDto | null>(null);
  const value = useMemo(() => ({ open, setOpen, currentRow, setCurrentRow }), [open, currentRow]);
  return <UsersDialogContext.Provider value={value}>{children}</UsersDialogContext.Provider>;
}

export function useUsersDialog(): UsersDialogContextValue {
  const context = useContext(UsersDialogContext);
  if (!context) {
    throw new Error('useUsersDialog 必须在 UsersProvider 内使用');
  }
  return context;
}
