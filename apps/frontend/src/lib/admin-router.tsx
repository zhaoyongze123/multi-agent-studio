import { useCallback, useMemo, type ComponentProps } from 'react';
import {
  Link as TanStackLink,
  useNavigate as useTanStackNavigate,
  useParams as useTanStackParams,
  useSearch as useTanStackSearch,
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

/** 基于 TanStack Router 原生 Search Params 的兼容 Hook */
export function useAdminSearchParams(): [
  URLSearchParams,
  (next: URLSearchParams | Record<string, string>, opts?: { replace?: boolean }) => void,
] {
  const rawSearch = useTanStackSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useTanStackNavigate();

  const searchParams = useMemo(() => {
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(rawSearch ?? {})) {
      if (val === undefined || val === null) continue;
      params.set(key, Array.isArray(val) ? val.join(',') : String(val));
    }
    return params;
  }, [rawSearch]);

  const setSearchParams = useCallback(
    (next: URLSearchParams | Record<string, string>, opts?: { replace?: boolean }) => {
      const entries =
        next instanceof URLSearchParams ? Array.from(next.entries()) : Object.entries(next);
      const nextObj: Record<string, string> = {};
      for (const [k, v] of entries) {
        if (v !== '') nextObj[k] = v;
      }
      void navigate({
        search: (() => nextObj) as never,
        replace: opts?.replace,
      });
    },
    [navigate],
  );

  return [searchParams, setSearchParams];
}
