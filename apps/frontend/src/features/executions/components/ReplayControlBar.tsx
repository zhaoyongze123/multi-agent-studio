import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';

interface ReplayControlBarProps {
  cursor: number;
  total: number;
  onCursorChange: (cursor: number) => void;
}

/** 回放步进控制条：上一步/下一步与滑块均直接写入画布 replayCursor */
export function ReplayControlBar({ cursor, total, onCursorChange }: ReplayControlBarProps) {
  if (total <= 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] bg-[var(--card)] px-3 py-2 pb-safe text-xs sm:flex-nowrap sm:gap-3 sm:px-4 sm:py-2.5">
      <Button
        variant="outline"
        size="sm"
        onClick={() => onCursorChange(Math.max(0, cursor - 1))}
        disabled={cursor <= 0}
        className="h-8"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">上一步</span>
      </Button>
      <span
        data-testid="replay-cursor-label"
        className="shrink-0 font-mono text-[11px] sm:w-28 sm:text-xs"
      >
        {cursor} / {total}
      </span>
      <Slider
        data-testid="replay-slider"
        min={0}
        max={total}
        step={1}
        value={[cursor]}
        onValueChange={(vals) => {
          if (vals[0] !== undefined) onCursorChange(vals[0]);
        }}
        className="min-w-[120px] flex-1"
      />
      <Button
        variant="outline"
        size="sm"
        onClick={() => onCursorChange(Math.min(total, cursor + 1))}
        disabled={cursor >= total}
        className="h-8"
      >
        <span className="hidden sm:inline">下一步</span>
        <ChevronRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
