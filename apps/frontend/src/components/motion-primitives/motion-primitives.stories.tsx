import type { Meta, StoryObj } from '@storybook/react-vite';
import { MotionConfig } from 'motion/react';
import { useRef, useState } from 'react';
import { MOTION_STAGGER, MOTION_TRANSITION } from '../../lib/motion.ts';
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

function PatternSection({
  id,
  name,
  category,
  children,
}: {
  id: string;
  name: string;
  category: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-[var(--foreground)]">
          {id} · {name}
        </div>
        <span className="rounded bg-[var(--muted)] px-2 py-0.5 text-[10px] text-[var(--muted-foreground)]">
          {category}
        </span>
      </div>
      {children}
    </section>
  );
}

function EntranceAndTextPatterns() {
  const [replayKey, setReplayKey] = useState(0);
  return (
    <PatternSection
      id="MP-006 / MP-007"
      name="Staggered Entrance & Text Reveal"
      category="欢迎页 / 空态首屏"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-[var(--muted-foreground)]">
          TextEffect (per=&quot;line&quot;) + AnimatedGroup (stagger={MOTION_STAGGER.normal}s)
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => setReplayKey((k) => k + 1)}>
          重播入场
        </Button>
      </div>
      <div key={replayKey} className="space-y-2">
        <TextEffect per="line" preset="fade-in-blur" as="h2" className="text-base font-semibold">
          经营数据分析与决策简报助手
        </TextEffect>
        <TextEffect per="line" preset="fade-in-blur" delay={0.12} className="text-[var(--muted-foreground)]">
          输入业务需求或上传台账文件，多智能体团队将协同处理并实时汇报进度。
        </TextEffect>
        <AnimatedGroup
          preset="blur-slide"
          staggerChildren={MOTION_STAGGER.normal}
          className="grid grid-cols-2 gap-2 pt-2"
        >
          <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
            核算出库批次差异率
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2.5">
            生成异常 SKU 风险简报
          </div>
        </AnimatedGroup>
      </div>
    </PatternSection>
  );
}

function RuntimeStatusPatterns() {
  const [stageText, setStageText] = useState<'正在思考' | '正在调用工具' | '正在生成回答' | '已完成'>('正在思考');
  const [elapsedSec, setElapsedSec] = useState(12);
  const isRunning = stageText !== '已完成';

  return (
    <PatternSection
      id="MP-008 / MP-009 / MP-010 / MP-012"
      name="Runtime Progress, Semantic Morph & Active Border"
      category="运行态反馈（终态静止）"
    >
      <div className="flex flex-wrap items-center gap-3">
        {isRunning ? (
          <TextShimmer className="text-sm font-medium">主 Agent 正在分析业务数据...</TextShimmer>
        ) : (
          <span className="text-sm font-medium text-[var(--foreground)]">主 Agent 已完成本次分析</span>
        )}
        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[var(--muted-foreground)]">
          · <SlidingNumber value={elapsedSec} />s
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => setElapsedSec((s) => s + 1)}>
          +1s
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <TextMorph className="text-sm font-medium">{stageText}</TextMorph>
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
      <div className="relative overflow-hidden rounded-lg border border-[var(--border)] p-3">
        {isRunning && <BorderTrail size={60} />}
        <div className="font-medium">
          {isRunning ? 'BorderTrail · 运行中子 Agent 节点（终态自动卸载）' : '子 Agent 节点已进入终态（静止）'}
        </div>
      </div>
    </PatternSection>
  );
}

function NavigationAndDisclosurePatterns() {
  const [tab, setTab] = useState<'a' | 'b'>('a');
  return (
    <PatternSection
      id="MP-001 / MP-004 / MP-005"
      name="Shared Element, Disclosure & TransitionPanel"
      category="空间连续性与渐进披露"
    >
      <Disclosure transition={MOTION_TRANSITION.disclosure}>
        <DisclosureTrigger>
          <Button type="button" variant="outline" size="sm">
            展开工具详情（MP-004）
          </Button>
        </DisclosureTrigger>
        <DisclosureContent>
          <div className="mt-2 rounded-md border border-[var(--border)] p-3">
            已执行 2 项操作：读取台账、核算差异率。
          </div>
        </DisclosureContent>
      </Disclosure>

      <div className="space-y-2 pt-1">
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
                transition={MOTION_TRANSITION.layout}
                className="bg-[var(--background)] shadow-xs"
              />
              <span className="relative z-10">Tab {item.toUpperCase()}</span>
            </button>
          ))}
        </div>
        <AnimatedBackground
          defaultValue="1"
          transition={MOTION_TRANSITION.layout}
          className="rounded bg-[var(--accent)]"
        >
          <button type="button" data-id="1" className="px-2.5 py-1 text-xs">
            AnimatedBackground A
          </button>
          <button type="button" data-id="2" className="px-2.5 py-1 text-xs">
            AnimatedBackground B
          </button>
        </AnimatedBackground>
        <TransitionPanel
          activeKey={tab}
          transition={MOTION_TRANSITION.normal}
          className="rounded-md border border-[var(--border)] p-3"
        >
          {tab === 'a' ? '工作区视图 A 内容（MP-005）' : '工作区视图 B 内容（MP-005）'}
        </TransitionPanel>
      </div>
    </PatternSection>
  );
}

function MorphingAndScrollPatterns() {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  return (
    <PatternSection
      id="MP-002 / MP-003 / MP-011"
      name="Morphing Popover, Morphing Dialog & ScrollProgress"
      category="形态展开与阅读进度"
    >
      <div className="flex flex-wrap items-center gap-4">
        <MorphingPopover transition={MOTION_TRANSITION.morph}>
          <MorphingPopoverTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
            打开 MorphingPopover（MP-003）
          </MorphingPopoverTrigger>
          <MorphingPopoverContent className="w-56 p-3">
            <div className="font-medium">来源速览</div>
            <p className="mt-1 text-[var(--muted-foreground)]">calc-report-v1.md · v1</p>
          </MorphingPopoverContent>
        </MorphingPopover>

        <MorphingDialog transition={MOTION_TRANSITION.morph}>
          <MorphingDialogTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
            打开 MorphingDialog 全屏预览（MP-002）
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
    </PatternSection>
  );
}

function MotionPrimitivesPlayground() {
  const [reducedMode, setReducedMode] = useState<'user' | 'always'>('user');

  return (
    <MotionConfig reducedMotion={reducedMode}>
      <div className="max-w-3xl space-y-5 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-4 py-2.5">
          <div>
            <div className="font-semibold text-[var(--foreground)]">
              Motion Pattern Playground（MP-001 – MP-012）
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              Tokens: src/lib/motion.ts · 当前 MotionConfig reducedMotion=&quot;{reducedMode}&quot;
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant={reducedMode === 'always' ? 'default' : 'outline'}
            onClick={() => setReducedMode((m) => (m === 'user' ? 'always' : 'user'))}
          >
            {reducedMode === 'always' ? '已开启 Reduced Motion 预览' : '模拟 Reduced Motion'}
          </Button>
        </div>

        <EntranceAndTextPatterns />
        <RuntimeStatusPatterns />
        <NavigationAndDisclosurePatterns />
        <MorphingAndScrollPatterns />
      </div>
    </MotionConfig>
  );
}

const meta: Meta<typeof MotionPrimitivesPlayground> = {
  title: 'Motion Primitives/Pattern Playground',
  component: MotionPrimitivesPlayground,
};

export default meta;
type Story = StoryObj<typeof MotionPrimitivesPlayground>;

export const PatternPlayground: Story = {};
export const EntranceAndText: Story = {
  render: () => (
    <div className="max-w-2xl p-4 text-xs">
      <EntranceAndTextPatterns />
    </div>
  ),
};
export const RuntimeStatus: Story = {
  render: () => (
    <div className="max-w-2xl p-4 text-xs">
      <RuntimeStatusPatterns />
    </div>
  ),
};
export const NavigationAndDisclosure: Story = {
  render: () => (
    <div className="max-w-2xl p-4 text-xs">
      <NavigationAndDisclosurePatterns />
    </div>
  ),
};
export const MorphingAndScroll: Story = {
  render: () => (
    <div className="max-w-2xl p-4 text-xs">
      <MorphingAndScrollPatterns />
    </div>
  ),
};
