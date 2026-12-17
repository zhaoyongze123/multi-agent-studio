import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  PauseCircle,
  RefreshCw,
  SkipForward,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Badge, type BadgeProps } from '../ui/badge.tsx';

export type KnownStatus =
  | 'draft'
  | 'published'
  | 'archived'
  | 'pending'
  | 'queued'
  | 'running'
  | 'retrying'
  | 'waiting_human'
  | 'completed'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'cancelling'
  | 'cancel_failed'
  | 'cancelled'
  | 'resolved'
  | 'connected'
  | 'reconnecting'
  | 'degraded'
  | 'disconnected'
  | 'error'
  | 'closed'
  | 'idle'
  | 'connecting';

interface StatusMeta {
  label: string;
  variant: NonNullable<BadgeProps['variant']>;
  icon: ReactNode;
}

const STATUS_META: Record<string, StatusMeta> = {
  draft: { label: '草稿', variant: 'default', icon: <FileEdit className="h-3 w-3" /> },
  published: { label: '已发布', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  archived: { label: '已归档', variant: 'default', icon: <PauseCircle className="h-3 w-3" /> },
  pending: { label: '待处理', variant: 'warning', icon: <Clock className="h-3 w-3" /> },
  queued: { label: '排队中', variant: 'info', icon: <Clock className="h-3 w-3" /> },
  running: {
    label: '执行中',
    variant: 'info',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  retrying: { label: '重试中', variant: 'warning', icon: <RefreshCw className="h-3 w-3" /> },
  waiting_human: {
    label: '待人工',
    variant: 'warning',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  completed: { label: '已完成', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  succeeded: { label: '成功', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  resolved: { label: '已处理', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  failed: { label: '失败', variant: 'danger', icon: <XCircle className="h-3 w-3" /> },
  skipped: { label: '已跳过', variant: 'default', icon: <SkipForward className="h-3 w-3" /> },
  cancelling: {
    label: '取消中',
    variant: 'warning',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  cancel_failed: {
    label: '取消失败',
    variant: 'danger',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  cancelled: { label: '已取消', variant: 'default', icon: <XCircle className="h-3 w-3" /> },
  connected: { label: '已连接', variant: 'success', icon: <Wifi className="h-3 w-3" /> },
  connecting: {
    label: '连接中',
    variant: 'info',
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  reconnecting: {
    label: '重连中',
    variant: 'warning',
    icon: <RefreshCw className="h-3 w-3 animate-spin" />,
  },
  degraded: { label: '降级', variant: 'warning', icon: <AlertTriangle className="h-3 w-3" /> },
  disconnected: { label: '未连接', variant: 'danger', icon: <WifiOff className="h-3 w-3" /> },
  error: { label: '异常', variant: 'danger', icon: <XCircle className="h-3 w-3" /> },
  closed: { label: '已关闭', variant: 'default', icon: <PauseCircle className="h-3 w-3" /> },
  idle: { label: '空闲', variant: 'default', icon: <Clock className="h-3 w-3" /> },
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * L3 StatusBadge: 统一业务状态语义映射（图标 + 文字 + 语义色）。
 */
export function StatusBadge({
  status,
  label,
  className,
  'data-testid': testId,
}: StatusBadgeProps) {
  const meta = STATUS_META[status] ?? {
    label: status,
    variant: 'default' as const,
    icon: <Clock className="h-3 w-3" />,
  };

  return (
    <Badge
      variant={meta.variant}
      data-testid={testId}
      className={className ? `gap-1 ${className}` : 'gap-1'}
    >
      {meta.icon}
      <span>{label ?? meta.label}</span>
    </Badge>
  );
}
