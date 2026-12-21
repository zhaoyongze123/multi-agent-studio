import { useState } from 'react';
import {
  BarChart3,
  Bot,
  Briefcase,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Compass,
  Cpu,
  Database,
  FileText,
  Layers,
  MessageSquare,
  Scale,
  ShieldCheck,
  Sparkles,
  Stamp,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ResourceAvatarDto, ResourceAvatarTone } from '@studio/contracts';
import { cn } from '../../lib/utils.ts';

export interface PresetAvatarIconMeta {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const PRESET_AVATAR_ICONS: PresetAvatarIconMeta[] = [
  { id: 'layers', label: '应用编排', icon: Layers },
  { id: 'sparkles', label: '智能助手', icon: Sparkles },
  { id: 'calculator', label: '数据计算', icon: Calculator },
  { id: 'shield-check', label: '核验风控', icon: ShieldCheck },
  { id: 'stamp', label: '审批治理', icon: Stamp },
  { id: 'bar-chart-3', label: '经营分析', icon: BarChart3 },
  { id: 'compass', label: '架构洞察', icon: Compass },
  { id: 'scale', label: '合规审计', icon: Scale },
  { id: 'clipboard-list', label: '台账单据', icon: ClipboardList },
  { id: 'check-circle-2', label: '质量复核', icon: CheckCircle2 },
  { id: 'file-text', label: '文档处理', icon: FileText },
  { id: 'database', label: '数据中心', icon: Database },
  { id: 'workflow', label: '流程引擎', icon: Workflow },
  { id: 'cpu', label: '模型推理', icon: Cpu },
  { id: 'briefcase', label: '业务协作', icon: Briefcase },
  { id: 'wrench', label: '运维工具', icon: Wrench },
  { id: 'message-square', label: '对话服务', icon: MessageSquare },
  { id: 'bot', label: '通用智能体', icon: Bot },
];

const ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  PRESET_AVATAR_ICONS.map((item) => [item.id, item.icon]),
);

export interface PresetAvatarToneMeta {
  id: ResourceAvatarTone;
  label: string;
  surfaceClass: string;
  swatchClass: string;
}

export const PRESET_AVATAR_TONES: PresetAvatarToneMeta[] = [
  {
    id: 'indigo',
    label: '靛蓝',
    surfaceClass:
      'bg-indigo-500/12 text-indigo-700 ring-indigo-500/20 dark:bg-indigo-400/15 dark:text-indigo-300 dark:ring-indigo-400/25',
    swatchClass: 'bg-indigo-500',
  },
  {
    id: 'blue',
    label: '海蓝',
    surfaceClass:
      'bg-blue-500/12 text-blue-700 ring-blue-500/20 dark:bg-blue-400/15 dark:text-blue-300 dark:ring-blue-400/25',
    swatchClass: 'bg-blue-500',
  },
  {
    id: 'cyan',
    label: '青色',
    surfaceClass:
      'bg-cyan-500/12 text-cyan-700 ring-cyan-500/20 dark:bg-cyan-400/15 dark:text-cyan-300 dark:ring-cyan-400/25',
    swatchClass: 'bg-cyan-500',
  },
  {
    id: 'emerald',
    label: '翠绿',
    surfaceClass:
      'bg-emerald-500/12 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/25',
    swatchClass: 'bg-emerald-500',
  },
  {
    id: 'violet',
    label: '紫罗兰',
    surfaceClass:
      'bg-violet-500/12 text-violet-700 ring-violet-500/20 dark:bg-violet-400/15 dark:text-violet-300 dark:ring-violet-400/25',
    swatchClass: 'bg-violet-500',
  },
  {
    id: 'amber',
    label: '琥珀',
    surfaceClass:
      'bg-amber-500/12 text-amber-700 ring-amber-500/20 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25',
    swatchClass: 'bg-amber-500',
  },
  {
    id: 'rose',
    label: '玫红',
    surfaceClass:
      'bg-rose-500/12 text-rose-700 ring-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/25',
    swatchClass: 'bg-rose-500',
  },
  {
    id: 'slate',
    label: '石墨',
    surfaceClass:
      'bg-slate-500/12 text-slate-700 ring-slate-500/20 dark:bg-slate-400/15 dark:text-slate-300 dark:ring-slate-400/25',
    swatchClass: 'bg-slate-500',
  },
];

const TONE_MAP: Record<ResourceAvatarTone, string> = Object.fromEntries(
  PRESET_AVATAR_TONES.map((item) => [item.id, item.surfaceClass]),
) as Record<ResourceAvatarTone, string>;

const SIZE_CLASSES = {
  xs: { box: 'h-5 w-5', icon: 'h-3 w-3', radius: 'rounded-md' },
  sm: { box: 'h-7 w-7', icon: 'h-3.5 w-3.5', radius: 'rounded-lg' },
  md: { box: 'h-9 w-9', icon: 'h-4 w-4', radius: 'rounded-lg' },
  lg: { box: 'h-11 w-11', icon: 'h-5 w-5', radius: 'rounded-xl' },
  xl: { box: 'h-14 w-14', icon: 'h-6 w-6', radius: 'rounded-2xl' },
} as const;

export interface ResourceAvatarProps {
  avatar?: ResourceAvatarDto | null;
  name: string;
  fallbackIcon?: string;
  fallbackTone?: ResourceAvatarTone;
  size?: keyof typeof SIZE_CLASSES;
  shape?: 'rounded' | 'circle';
  className?: string;
  'data-testid'?: string;
}

function deterministicTone(seed: string): ResourceAvatarTone {
  const tones: ResourceAvatarTone[] = ['indigo', 'blue', 'cyan', 'emerald', 'violet', 'amber'];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return tones[hash % tones.length] ?? 'indigo';
}

/**
 * 统一资源头像组件：复用于应用广场、对话身份栏、子 Agent 汇报、执行拓扑与选择器。
 * - 支持自定义上传图片（加载失败自动平滑回退到预设图标）
 * - 支持预设图标 + 语义色系（严格遵守设计 Token，零裸 hex）
 */
export function ResourceAvatar({
  avatar,
  name,
  fallbackIcon = 'layers',
  fallbackTone,
  size = 'md',
  shape = 'rounded',
  className,
  'data-testid': testId,
}: ResourceAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeMeta = SIZE_CLASSES[size];
  const radiusClass = shape === 'circle' ? 'rounded-full' : sizeMeta.radius;

  if (avatar?.kind === 'image' && avatar.imageUrl && !imgFailed) {
    return (
      <span
        data-testid={testId}
        data-avatar-kind="image"
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-[var(--muted)] ring-1 ring-inset ring-[var(--border)]',
          sizeMeta.box,
          radiusClass,
          className,
        )}
      >
        <img
          src={avatar.imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  const iconKey = (avatar?.kind === 'preset' ? avatar.presetIcon : undefined) || fallbackIcon;
  const toneKey: ResourceAvatarTone =
    (avatar?.kind === 'preset' ? avatar.colorTone : undefined) ||
    fallbackTone ||
    deterministicTone(name || iconKey);

  const IconComp = ICON_MAP[iconKey] ?? Layers;
  const toneClass = TONE_MAP[toneKey] ?? TONE_MAP.indigo;

  return (
    <span
      data-testid={testId}
      data-avatar-kind="preset"
      data-avatar-icon={iconKey}
      data-avatar-tone={toneKey}
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center ring-1 ring-inset',
        sizeMeta.box,
        radiusClass,
        toneClass,
        className,
      )}
    >
      <IconComp className={sizeMeta.icon} />
    </span>
  );
}
