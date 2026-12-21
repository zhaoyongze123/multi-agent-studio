import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../ui/button.tsx';
import { AnimatedBackgroundIndicator } from './animated-background.tsx';
import { AnimatedGroup } from './animated-group.tsx';
import { BorderTrail } from './border-trail.tsx';
import { Disclosure, DisclosureContent, DisclosureTrigger } from './disclosure.tsx';
import { TextMorph } from './text-morph.tsx';
import { TextShimmer } from './text-shimmer.tsx';
import { TransitionPanel } from './transition-panel.tsx';

function MotionPrimitivesShowcase() {
  const [tab, setTab] = useState<'a' | 'b'>('a');
  const [stageText, setStageText] = useState<'正在思考' | '正在调用工具'>('正在思考');
  return (
    <div className="max-w-lg space-y-6 p-4 text-xs">
      <div className="space-y-1">
        <div className="font-medium text-[var(--muted-foreground)]">TextShimmer</div>
        <TextShimmer className="text-sm font-medium">主 Agent 正在分析业务数据...</TextShimmer>
      </div>

      <div className="space-y-1">
        <div className="font-medium text-[var(--muted-foreground)]">Disclosure</div>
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
      </div>

      <div className="space-y-2">
        <div className="flex gap-2">
          <Button size="sm" variant={tab === 'a' ? 'default' : 'outline'} onClick={() => setTab('a')}>
            视图 A
          </Button>
          <Button size="sm" variant={tab === 'b' ? 'default' : 'outline'} onClick={() => setTab('b')}>
            视图 B
          </Button>
        </div>
        <TransitionPanel activeKey={tab} className="rounded-md border border-[var(--border)] p-3">
          {tab === 'a' ? '工作区视图 A 内容' : '工作区视图 B 内容'}
        </TransitionPanel>
      </div>

      <AnimatedGroup className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-[var(--border)] p-2">提示卡 1</div>
        <div className="rounded-md border border-[var(--border)] p-2">提示卡 2</div>
      </AnimatedGroup>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="font-medium text-[var(--muted-foreground)]">TextMorph</div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setStageText((prev) => (prev === '正在思考' ? '正在调用工具' : '正在思考'))
            }
          >
            切换状态
          </Button>
        </div>
        <TextMorph className="text-sm font-medium">{stageText}</TextMorph>
      </div>

      <div className="space-y-2">
        <div className="font-medium text-[var(--muted-foreground)]">AnimatedBackgroundIndicator</div>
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
                className="bg-[var(--background)] shadow-sm"
              />
              <span className="relative z-10">Tab {item.toUpperCase()}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-lg border border-[var(--border)] p-3">
        <BorderTrail />
        <div className="font-medium">BorderTrail · 运行中节点</div>
      </div>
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
