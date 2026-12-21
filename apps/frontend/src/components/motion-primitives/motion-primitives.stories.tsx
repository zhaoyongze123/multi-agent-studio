import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../ui/button.tsx';
import { AnimatedGroup } from './animated-group.tsx';
import { Disclosure, DisclosureContent, DisclosureTrigger } from './disclosure.tsx';
import { TextShimmer } from './text-shimmer.tsx';
import { TransitionPanel } from './transition-panel.tsx';

function MotionPrimitivesShowcase() {
  const [tab, setTab] = useState<'a' | 'b'>('a');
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
