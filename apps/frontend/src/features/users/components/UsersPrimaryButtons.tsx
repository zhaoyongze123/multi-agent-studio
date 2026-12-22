import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUsersDialog } from './UsersProvider';

export function UsersPrimaryButtons() {
  const { setOpen, setCurrentRow } = useUsersDialog();
  return (
    <Button
      type="button"
      size="sm"
      className="gap-1.5"
      data-testid="create-user-btn"
      onClick={() => {
        setCurrentRow(null);
        setOpen('create');
      }}
    >
      <UserPlus className="h-4 w-4" />
      新增用户
    </Button>
  );
}
