import { ArrowLeft } from 'lucide-react';
import { useCanGoBack, useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { resolveAdminParent } from '../navigation';

/**
 * 详情/子路由统一返回入口：
 * - 存在站内历史时后退浏览器历史（恢复来源 URL 查询状态与滚动位置）；
 * - 直接访问/无历史时回退到 route-manifest 声明的真实上级路由，并透传当前查询状态。
 */
export function AdminBackButton() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const parent = resolveAdminParent(pathname);
  const canGoBack = useCanGoBack();
  const router = useRouter();
  const navigate = useNavigate();

  if (!parent) return null;

  const handleBack = () => {
    if (canGoBack) {
      router.history.back();
      return;
    }
    void navigate({ to: parent.path as never, search: true });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      data-testid="admin-back-btn"
      aria-label={`返回${parent.label}`}
      onClick={handleBack}
      className="h-7 shrink-0 px-2 text-xs"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      返回
    </Button>
  );
}
