import { SlidingNumber } from '@/components/ui/upstream/motion-primitives/sliding-number';
import { TextMorph } from '@/components/ui/upstream/motion-primitives/text-morph';
import { TextShimmer } from '@/components/ui/upstream/motion-primitives/text-shimmer';
import { cn } from '@/lib/utils';
import { formatElapsedParts, type ElapsedTimeParts } from './elapsed';

export { formatElapsedParts, type ElapsedTimeParts };

export interface ProcessingStatusLineProps {
  /** 主阶段文案（如：正在思考、正在调用工具、已完成） */
  label: string;
  /** 可选细节文案（active=true 时以流光提示，active=false 时不闪烁或静态展示） */
  detail?: string;
  /** 是否处于真实活跃执行态；终态必须置为 false 以立刻停止动画 */
  active: boolean;
  /** 当 active=false 且提供 detail 时，是否仍以静态文字展示 detail（默认 false，仅运行态展示） */
  showDetailWhenIdle?: boolean;
  /** 外部已计算好的耗时（如 useElapsedSeconds 返回值）；未传时可退化使用 durationMs */
  elapsed?: ElapsedTimeParts;
  /** 静态总耗时（毫秒），当未传 elapsed 时使用 */
  durationMs?: number | null;
  className?: string;
  labelClassName?: string;
  detailClassName?: string;
  'data-testid'?: string;
}

/**
 * 运行状态语义行（MP-008 + MP-009 + MP-010 组合模式）
 *
 * 组合语义文本变形（TextMorph）、不确定态流光（TextShimmer）与等宽数字计时（SlidingNumber），
 * 用于对话流实时状态、执行时间线或任务进度条。
 */
export function ProcessingStatusLine({
  label,
  detail,
  active,
  showDetailWhenIdle = false,
  elapsed,
  durationMs,
  className,
  labelClassName,
  detailClassName,
  'data-testid': dataTestId,
}: ProcessingStatusLineProps) {
  const resolvedElapsed = elapsed ?? formatElapsedParts(durationMs);

  return (
    <div
      data-testid={dataTestId}
      className={cn(
        'inline-flex flex-wrap items-center gap-1.5 py-0.5 text-xs text-[var(--muted-foreground)]',
        className,
      )}
    >
      <TextMorph
        as="span"
        className={cn(
          'text-xs font-medium',
          active ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]',
          labelClassName,
        )}
      >
        {label}
      </TextMorph>

      {detail && active ? (
        <TextShimmer as="span" className={cn('text-[11px]', detailClassName)}>
          {detail}
        </TextShimmer>
      ) : detail && showDetailWhenIdle ? (
        <span className={cn('text-[11px] text-[var(--muted-foreground)]', detailClassName)}>
          {detail}
        </span>
      ) : null}

      {resolvedElapsed.hasValue ? (
        resolvedElapsed.totalSeconds === 0 &&
        resolvedElapsed.ms > 0 &&
        resolvedElapsed.ms < 1000 ? (
          <span className="font-mono text-[11px] tabular-nums">· {resolvedElapsed.ms}ms</span>
        ) : (
          <span className="inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
            <span>·</span>
            {resolvedElapsed.minutes > 0 && (
              <>
                <SlidingNumber value={resolvedElapsed.minutes} />
                <span>m</span>
              </>
            )}
            <SlidingNumber
              value={resolvedElapsed.seconds}
              padStart={resolvedElapsed.minutes > 0}
            />
            <span>s</span>
          </span>
        )
      ) : null}
    </div>
  );
}
