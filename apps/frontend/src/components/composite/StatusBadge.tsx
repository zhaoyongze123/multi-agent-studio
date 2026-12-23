import type { ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  PauseCircle,
  RefreshCw,
  Send,
  SkipForward,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  ENTITY_STATUS_TAXONOMY,
  resolveEntityStatusMeta,
  type StatusCategory,
} from '@studio/contracts';
import { Badge, type BadgeProps } from '../ui/badge.tsx';

export type KnownStatus =
  | 'active'
  | 'untested'
  | 'configured'
  | 'draft'
  | 'published'
  | 'disabled'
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
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'rejected'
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
  active: { label: '正常', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  untested: { label: '未检测', variant: 'default', icon: <Clock className="h-3 w-3" /> },
  configured: { label: '已配置', variant: 'info', icon: <CheckCircle2 className="h-3 w-3" /> },
  draft: { label: '草稿', variant: 'default', icon: <FileEdit className="h-3 w-3" /> },
  published: { label: '已发布', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  disabled: { label: '已停用', variant: 'warning', icon: <PauseCircle className="h-3 w-3" /> },
  archived: { label: '已归档', variant: 'default', icon: <PauseCircle className="h-3 w-3" /> },
  pending: { label: '待处理', variant: 'warning', icon: <Clock className="h-3 w-3" /> },
  queued: { label: '排队中', variant: 'info', icon: <Clock className="h-3 w-3" /> },
  running: {
    label: '执行中',
    variant: 'info',
    icon: <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />,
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
    icon: <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />,
  },
  cancel_failed: {
    label: '取消失败',
    variant: 'danger',
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  cancelled: { label: '已取消', variant: 'default', icon: <XCircle className="h-3 w-3" /> },
  submitted: { label: '已提交', variant: 'info', icon: <Send className="h-3 w-3" /> },
  in_review: { label: '审批中', variant: 'warning', icon: <Clock className="h-3 w-3" /> },
  approved: { label: '已批准', variant: 'success', icon: <CheckCircle2 className="h-3 w-3" /> },
  rejected: { label: '已驳回', variant: 'danger', icon: <XCircle className="h-3 w-3" /> },
  connected: { label: '已连接', variant: 'success', icon: <Wifi className="h-3 w-3" /> },
  connecting: {
    label: '连接中',
    variant: 'info',
    icon: <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />,
  },
  reconnecting: {
    label: '重连中',
    variant: 'warning',
    icon: <RefreshCw className="h-3 w-3 animate-spin motion-reduce:animate-none" />,
  },
  degraded: { label: '降级', variant: 'warning', icon: <AlertTriangle className="h-3 w-3" /> },
  disconnected: { label: '未连接', variant: 'danger', icon: <WifiOff className="h-3 w-3" /> },
  error: { label: '异常', variant: 'danger', icon: <XCircle className="h-3 w-3" /> },
  closed: { label: '已关闭', variant: 'default', icon: <PauseCircle className="h-3 w-3" /> },
  idle: { label: '空闲', variant: 'default', icon: <Clock className="h-3 w-3" /> },
};

function iconForEntityTone(tone: NonNullable<BadgeProps['variant']>, normalizedStatus: string) {
  if (normalizedStatus === 'submitted') return <Send className="h-3 w-3" />;
  if (tone === 'success') return <CheckCircle2 className="h-3 w-3" />;
  if (tone === 'danger') return <XCircle className="h-3 w-3" />;
  if (tone === 'warning') return <Clock className="h-3 w-3" />;
  if (tone === 'info') return <Send className="h-3 w-3" />;
  return <Clock className="h-3 w-3" />;
}

export interface StatusBadgeProps {
  status: string;
  label?: string;
  /** 三层状态体系分类：execution（技术执行态）/ outcome（业务结论态）/ entity（业务对象态） */
  category?: StatusCategory;
  className?: string;
  'data-testid'?: string;
}

/**
 * L3 StatusBadge: 统一三层状态语义映射（图标 + 文字 + 语义色）。
 * - entity 态消费 @studio/contracts 单一事实源（submitted -> info 蓝色，approved -> success 绿色）
 */
export function StatusBadge({
  status,
  label,
  category,
  className,
  'data-testid': testId,
}: StatusBadgeProps) {
  const normalized = status.trim().toLowerCase();
  let meta: StatusMeta;

  if (category === 'entity' || (normalized in ENTITY_STATUS_TAXONOMY && !STATUS_META[normalized])) {
    const resolved = resolveEntityStatusMeta(status);
    meta = {
      label: resolved.label,
      variant: resolved.tone,
      icon: iconForEntityTone(resolved.tone, normalized),
    };
  } else {
    meta = STATUS_META[normalized] ?? {
      label: status,
      variant: 'default' as const,
      icon: <Clock className="h-3 w-3" />,
    };
  }

  return (
    <Badge
      variant={meta.variant}
      data-testid={testId}
      data-status-category={category}
      className={className ? `gap-1 ${className}` : 'gap-1'}
    >
      {meta.icon}
      {label ?? meta.label}
    </Badge>
  );
}
