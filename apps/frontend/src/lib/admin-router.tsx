import { useCallback, useMemo, useSyncExternalStore, type ComponentProps } from 'react';
import {
  Link as TanStackLink,
  useNavigate as useTanStackNavigate,
  useParams as useTanStackParams,
} from '@tanstack/react-router';

export type AdminLinkProps = Omit<ComponentProps<typeof TanStackLink>, 'to'> & {
  to: string;
};

/** 管理端内部路由链接（基于 @tanstack/react-router） */
export function AdminLink({ to, ...rest }: AdminLinkProps) {
  return <TanStackLink to={to as never} {...rest} />;
}

/** 读取当前管理端路由动态参数 */
export function useAdminParams<T extends Record<string, string | undefined>>(): Partial<T> {
  return useTanStackParams({ strict: false }) as Partial<T>;
}

/** 返回兼容 `(to: string) => void` 的管理端导航函数 */
export function useAdminNavigate() {
  const navigate = useTanStackNavigate();
  return useCallback(
    (to: string) => {
      void navigate({ to: to as never });
    },
    [navigate],
  );
}

const ADMIN_SEARCH_EVENT = 'studio:admin-search-change';

function subscribeSearch(callback: () => void): () => void {
  window.addEventListener('popstate', callback);
  window.addEventListener(ADMIN_SEARCH_EVENT, callback);
  return () => {
    window.removeEventListener('popstate', callback);
    window.removeEventListener(ADMIN_SEARCH_EVENT, callback);
  };
}

function getSearchSnapshot(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

/** 兼容 `[searchParams, setSearchParams]` 的 URL 查询参数 Hook */
export function useAdminSearchParams(): [
  URLSearchParams,
  (next: URLSearchParams | Record<string, string>, opts?: { replace?: boolean }) => void,
] {
  const searchString = useSyncExternalStore(subscribeSearch, getSearchSnapshot, () => '');
  const searchParams = useMemo(() => new URLSearchParams(searchString), [searchString]);

  const setSearchParams = useCallback(
    (next: URLSearchParams | Record<string, string>, opts?: { replace?: boolean }) => {
      if (typeof window === 'undefined') return;
      const params = next instanceof URLSearchParams ? next : new URLSearchParams(next);
      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
      if (opts?.replace) {
        window.history.replaceState(window.history.state, '', nextUrl);
      } else {
        window.history.pushState(window.history.state, '', nextUrl);
      }
      window.dispatchEvent(new Event(ADMIN_SEARCH_EVENT));
    },
    [],
  );

  return [searchParams, setSearchParams];
}
