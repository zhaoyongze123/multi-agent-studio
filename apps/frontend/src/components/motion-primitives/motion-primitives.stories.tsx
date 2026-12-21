import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Button } from '../ui/button.tsx';
import {
  AnimatedBackground,
  AnimatedBackgroundIndicator,
} from './animated-background.tsx';
import { AnimatedGroup } from './animated-group.tsx';
import { BorderTrail } from './border-trail.tsx';
import { Disclosure, DisclosureContent, DisclosureTrigger } from './disclosure.tsx';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogSubtitle,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from './morphing-dialog.tsx';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from './morphing-popover.tsx';
import { ScrollProgress } from './scroll-progress.tsx';
import { SlidingNumber } from './sliding-number.tsx';
import { TextEffect } from './text-effect.tsx';
import { TextMorph } from './text-morph.tsx';
import { TextShimmer } from './text-shimmer.tsx';
import { TransitionPanel } from './transition-panel.tsx';

function MotionPrimitivesShowcase() {
  const [tab, setTab] = useState<'a' | 'b'>('a');
  const [stageText, setStageText] = useState<'正在思考' | '正在调用工具' | '正在生成回答' | '已完成'>('正在思考');
  const [elapsedSec, setElapsedSec] = useState(12);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  return (
    <div className="max-w-2xl space-y-6 p-4 text-xs">
      <section className="space-y-2 rounded-xl border border-[var(--border)] p-4">
        <div className="font-semibold text-[var(--foreground)]">1. 欢迎页入场（TextEffect + AnimatedGroup）</div>
        <TextEffect per="char" preset="fade-in-blur" as="h2" className="text-base font-semibold">
          经营数据分析与决策简报助手
        </TextEffect>
        <TextEffect per="line" preset="fade-in-blur" delay={0.12} className="text-[var(--muted-foreground)]">
          输入您的业务需求或上传任务文件，多智能体团队将协同处理并实时汇报进度。
        </TextEffect>
        <AnimatedGroup preset="blur-slide" staggerChildren={0.05} className="grid grid-cols-2 gap-2 pt-2">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
            核算出库批次差异率
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
            生成异常 SKU 风险简报
          </div>
        </AnimatedGroup>
      </section>

      <section className="space-y-3 rounded-xl border border-[var(--border)] p-4">
        <div className="font-semibold text-[var(--foreground)]">
          2. 运行状态与实时计时（TextShimmer + TextMorph + SlidingNumber）
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <TextShimmer className="text-sm font-medium">主 Agent 正在分析业务数据...</TextShimmer>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--muted-foreground)]">
            · <SlidingNumber value={elapsedSec} />s
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => setElapsedSec((s) => s + 1)}>
            +1s
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <TextMorph className="text-sm font-medium">{stageText}</TextMorph>
          {stageText !== '已完成' && (
            <TextShimmer className="text-[11px]">协同处理中...</TextShimmer>
          )}
          <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-[var(--muted-foreground)]">
            · <SlidingNumber value={elapsedSec} />s
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setStageText((prev) =>
                prev === '正在思考'
                  ? '正在调用工具'
                  : prev === '正在调用工具'
                    ? '正在生成回答'
                    : prev === '正在生成回答'
                      ? '已完成'
                      : '正在思考',
              )
            }
          >
            切换阶段
          </Button>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-[var(--border)] p-4">
        <div className="font-semibold text-[var(--foreground)]">
          3. 协作过程与工作区（Disclosure + BorderTrail + AnimatedBackground + TransitionPanel）
        </div>
        <Disclosure>
          <DisclosureTrigger>
            <Button type="button" variant="outline" size="sm">
              展开工具详情
            </Button>
          </DisclosureTrigger>
          <DisclosureContent>
            <div className="mt-2 rounded-md border border-[var(--border)] p-3">
              已执行 2 项操作：读取台账、核算差异率。
            </div>
          </DisclosureContent>
        </Disclosure>

        <div className="relative overflow-hidden rounded-lg border border-[var(--border)] p-3">
          <BorderTrail size={60} />
          <div className="font-medium">BorderTrail · 运行中子 Agent 节点</div>
        </div>

        <div className="space-y-2">
          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--muted)]/40 p-1">
            {(['a', 'b'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className="relative rounded px-3 py-1 text-xs font-medium"
              >
                <AnimatedBackgroundIndicator
                  active={tab === item}
                  layoutGroupId="story-tabs-bg"
                  className="bg-[var(--background)] shadow-xs"
                />
                <span className="relative z-10">Tab {item.toUpperCase()}</span>
              </button>
            ))}
          </div>
          <AnimatedBackground defaultValue="1" className="rounded bg-[var(--accent)]">
            <button type="button" data-id="1" className="px-2.5 py-1 text-xs">
              官方 AnimatedBackground A
            </button>
            <button type="button" data-id="2" className="px-2.5 py-1 text-xs">
              官方 AnimatedBackground B
            </button>
          </AnimatedBackground>
          <TransitionPanel activeKey={tab} className="rounded-md border border-[var(--border)] p-3">
            {tab === 'a' ? '工作区视图 A 内容' : '工作区视图 B 内容'}
          </TransitionPanel>
        </div>
      </section>

      <section className="space-y-3 rounded-xl border border-[var(--border)] p-4">
        <div className="font-semibold text-[var(--foreground)]">
          4. 浮层、全屏预览与阅读进度（MorphingPopover + MorphingDialog + ScrollProgress）
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <MorphingPopover>
            <MorphingPopoverTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
              打开 MorphingPopover
            </MorphingPopoverTrigger>
            <MorphingPopoverContent className="w-56 p-3">
              <div className="font-medium">来源速览</div>
              <p className="mt-1 text-[var(--muted-foreground)]">calc-report-v1.md · v1</p>
            </MorphingPopoverContent>
          </MorphingPopover>

          <MorphingDialog>
            <MorphingDialogTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
              打开 MorphingDialog 全屏预览
            </MorphingDialogTrigger>
            <MorphingDialogContainer>
              <MorphingDialogContent className="relative w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-lg">
                <MorphingDialogTitle className="text-sm font-semibold">
                  calc-report-v1.md
                </MorphingDialogTitle>
                <MorphingDialogSubtitle className="text-xs text-[var(--muted-foreground)]">
                  产物全屏预览
                </MorphingDialogSubtitle>
                <MorphingDialogDescription className="mt-3 text-xs leading-relaxed">
                  实发合计 320，开票合计 300，差异率 6.25%。
                </MorphingDialogDescription>
                <MorphingDialogClose />
              </MorphingDialogContent>
            </MorphingDialogContainer>
          </MorphingDialog>
        </div>

        <div
          ref={scrollContainerRef}
          className="relative h-24 overflow-y-auto rounded-md border border-[var(--border)]"
        >
          <ScrollProgress containerRef={scrollContainerRef} className="sticky top-0 z-10" />
          <div className="space-y-2 p-3 text-[var(--muted-foreground)]">
            <p>长文档滚动进度条示例（第一段）</p>
            <p>长文档滚动进度条示例（第二段）</p>
            <p>长文档滚动进度条示例（第三段）</p>
            <p>长文档滚动进度条示例（第四段）</p>
            <p>长文档滚动进度条示例（第五段）</p>
          </div>
        </div>
      </section>
    </div>
  );
}

const meta: Meta<typeof MotionPrimitivesShowcase> = {
  title: 'Motion Primitives/Showcase',
  component: MotionPrimitivesShowcase,
};

export default meta;
type Story = StoryObj<typeof MotionPrimitivesShowcase>;

export const Default: Story = {};
