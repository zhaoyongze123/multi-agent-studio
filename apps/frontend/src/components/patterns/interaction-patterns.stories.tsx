import type { Meta, StoryObj } from '@storybook/react-vite';
import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogSubtitle,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from '../motion-primitives/morphing-dialog.tsx';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from '../motion-primitives/morphing-popover.tsx';
import { Button } from '../ui/button.tsx';
import { AnimatedSegmentedTabs } from './AnimatedTabs.tsx';
import { ExpandableSection } from './ExpandableSection.tsx';
import { ProcessingStatusLine } from './ProcessingStatusLine.tsx';

function CorePatternsDemo() {
  const [tab, setTab] = useState('overview');
  const [stageIdx, setStageIdx] = useState(0);
  const [seconds, setSeconds] = useState(8);
  const [reducedMode, setReducedMode] = useState<'user' | 'always'>('user');

  const stages = [
    { label: '正在思考', detail: '拆解业务指标...', active: true },
    { label: '正在调用工具', detail: '查询库存台账', active: true },
    { label: '正在生成回答', detail: '汇总差异简报...', active: true },
    { label: '已完成', detail: '全部步骤已收敛', active: false },
  ] as const;

  const currentStage = stages[stageIdx]!;

  return (
    <MotionConfig reducedMotion={reducedMode}>
      <div className="max-w-2xl space-y-5 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-4 py-2.5">
          <div>
            <div className="font-semibold text-[var(--foreground)]">
              Interaction Patterns · 可复用高层交互模式
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              源码位置：src/components/patterns/
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant={reducedMode === 'always' ? 'default' : 'outline'}
            onClick={() => setReducedMode((m) => (m === 'user' ? 'always' : 'user'))}
          >
            {reducedMode === 'always' ? 'Reduced Motion: ON' : 'Reduced Motion: OFF'}
          </Button>
        </div>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            1. AnimatedSegmentedTabs（共享元素导航 + 内容协调切换）
          </div>
          <AnimatedSegmentedTabs
            layoutGroupId="pattern-demo-tabs"
            value={tab}
            onValueChange={setTab}
            items={[
              {
                id: 'overview',
                label: '执行概览',
                content: (
                  <div className="rounded-md border border-[var(--border)] p-3 text-[var(--muted-foreground)]">
                    概览面板：支持快速连点即时转向，不锁死交互。
                  </div>
                ),
              },
              {
                id: 'detail',
                label: '参数详情',
                content: (
                  <div className="rounded-md border border-[var(--border)] p-3 text-[var(--muted-foreground)]">
                    详情面板：由 TransitionPanel 协调退出与进入过渡。
                  </div>
                ),
              },
              {
                id: 'audit',
                label: '审计日志',
                content: (
                  <div className="rounded-md border border-[var(--border)] p-3 text-[var(--muted-foreground)]">
                    审计面板：键盘方向键与 Tab 导航完整保留。
                  </div>
                ),
              },
            ]}
          />
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            2. ExpandableSection（渐进披露折叠区块）
          </div>
          <ExpandableSection
            title={<span className="font-medium text-[var(--foreground)]">读取出库台账</span>}
            trailing={<span className="font-mono tabular-nums">340ms</span>}
          >
            <div className="ml-2 mt-1 rounded-md border border-[var(--border)] bg-[var(--muted)]/30 p-3 text-[var(--muted-foreground)]">
              参数：batchId=&quot;2026-Q4-01&quot; · 返回 128 条记录
            </div>
          </ExpandableSection>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            3. ProcessingStatusLine（状态语义变形 + 流光 + 等宽计时）
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ProcessingStatusLine
              label={currentStage.label}
              detail={currentStage.detail}
              active={currentStage.active}
              showDetailWhenIdle
              durationMs={seconds * 1000}
            />
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setSeconds((s) => s + 1)}>
                +1s
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setStageIdx((i) => (i + 1) % stages.length)}
              >
                切换状态
              </Button>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            4. MorphingPopover &amp; MorphingDialog（原地形态展开）
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <MorphingPopover>
              <MorphingPopoverTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
                来源芯片速览
              </MorphingPopoverTrigger>
              <MorphingPopoverContent className="w-56 p-3">
                <div className="font-medium">台账数据源</div>
                <p className="mt-1 text-[var(--muted-foreground)]">inventory-2026q4.xlsx · Sheet1</p>
              </MorphingPopoverContent>
            </MorphingPopover>

            <MorphingDialog>
              <MorphingDialogTrigger className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs">
                产物全屏预览
              </MorphingDialogTrigger>
              <MorphingDialogContainer>
                <MorphingDialogContent className="relative w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-lg">
                  <MorphingDialogTitle className="text-sm font-semibold">
                    差异率核算报告
                  </MorphingDialogTitle>
                  <MorphingDialogSubtitle className="text-xs text-[var(--muted-foreground)]">
                    支持 Escape 与遮罩点击即时关闭
                  </MorphingDialogSubtitle>
                  <MorphingDialogDescription className="mt-3 text-xs leading-relaxed">
                    实发合计 320，开票合计 300，差异率 6.25%。
                  </MorphingDialogDescription>
                  <MorphingDialogClose />
                </MorphingDialogContent>
              </MorphingDialogContainer>
            </MorphingDialog>
          </div>
        </section>
      </div>
    </MotionConfig>
  );
}

const meta: Meta<typeof CorePatternsDemo> = {
  title: 'Interaction Patterns/Core Patterns',
  component: CorePatternsDemo,
};

export default meta;
type Story = StoryObj<typeof CorePatternsDemo>;

export const AllCorePatterns: Story = {};
export const NavigationAndContentSwitcher: Story = {
  render: () => {
    const [tab, setTab] = useState('a');
    return (
      <div className="max-w-lg p-4 text-xs">
        <AnimatedSegmentedTabs
          layoutGroupId="story-nav-tabs"
          value={tab}
          onValueChange={setTab}
          items={[
            { id: 'a', label: '概览', content: <div className="rounded border p-3">概览内容</div> },
            { id: 'b', label: '拓扑', content: <div className="rounded border p-3">拓扑说明</div> },
          ]}
        />
      </div>
    );
  },
};
export const ProgressiveDisclosure: Story = {
  render: () => (
    <div className="max-w-lg p-4 text-xs">
      <ExpandableSection title="展开工具参数" trailing="120ms" defaultOpen>
        <div className="ml-2 mt-1 rounded border p-3 text-[var(--muted-foreground)]">
          支持键盘 Enter/Space 与点击即时打断。
        </div>
      </ExpandableSection>
    </div>
  ),
};
export const ProcessingFeedback: Story = {
  render: () => (
    <div className="max-w-lg space-y-2 p-4 text-xs">
      <ProcessingStatusLine label="正在调用工具" detail="核算差异率" active durationMs={12_000} />
      <ProcessingStatusLine label="已完成" active={false} durationMs={18_400} />
    </div>
  ),
};
