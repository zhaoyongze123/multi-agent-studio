import { UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useUsersDialog } from './UsersProvider';

export function UsersPrimaryButtons() {
  const { setOpen, setCurrentRow } = useUsersDialog();
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        className="space-x-1"
        data-testid="create-user-btn"
        onClick={() => {
          setCurrentRow(null);
          setOpen('create');
        }}
      >
        <span>新增用户</span>
        <UserPlus size={18} />
      </Button>
    </div>
  );
}
