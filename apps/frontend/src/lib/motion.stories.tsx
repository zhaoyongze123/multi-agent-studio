import type { Meta, StoryObj } from '@storybook/react-vite';
import { MotionConfig, motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '../components/ui/button.tsx';
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_SPRING,
  MOTION_STAGGER,
  MOTION_TRANSITION,
} from './motion.ts';

function MotionTokensShowcase() {
  const [replayKey, setReplayKey] = useState(0);
  const [reducedMode, setReducedMode] = useState<'user' | 'always'>('user');

  const durationRows = [
    { name: 'fast', value: `${MOTION_DURATION.fast * 1000}ms`, transition: MOTION_TRANSITION.fast, note: 'Hover / Active / 图标反馈' },
    { name: 'normal', value: `${MOTION_DURATION.normal * 1000}ms`, transition: MOTION_TRANSITION.normal, note: 'Tab 切换 / 面板进入 / Disclosure' },
    { name: 'slow', value: `${MOTION_DURATION.slow * 1000}ms`, transition: MOTION_TRANSITION.slow, note: '复杂抽屉 / 形态展开' },
    { name: 'spring.snappy', value: 'bounce 0.08', transition: MOTION_SPRING.snappy, note: 'Shared Element (layoutId)' },
    { name: 'spring.morph', value: 'k=320 d=30', transition: MOTION_SPRING.morph, note: 'MorphingDialog / Popover' },
  ];

  const semanticTokens = [
    { token: '--running', label: 'Running' },
    { token: '--success', label: 'Success' },
    { token: '--warning', label: 'Warning' },
    { token: '--destructive', label: 'Destructive' },
  ];

  return (
    <MotionConfig reducedMotion={reducedMode}>
      <div className="max-w-3xl space-y-5 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-4 py-3">
          <div>
            <div className="text-sm font-semibold text-[var(--foreground)]">
              Foundations · Motion & Semantic Tokens
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              CSS ↔ JS 1:1 对齐（index.css &amp; src/lib/motion.ts）· outExpo: [{MOTION_EASE.outExpo.join(', ')}] · stagger: {MOTION_STAGGER.normal}s
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={reducedMode === 'always' ? 'default' : 'outline'}
              onClick={() => setReducedMode((m) => (m === 'user' ? 'always' : 'user'))}
            >
              {reducedMode === 'always' ? 'Reduced Motion: ON' : 'Reduced Motion: OFF'}
            </Button>
            <Button type="button" size="sm" onClick={() => setReplayKey((k) => k + 1)}>
              重播对比
            </Button>
          </div>
        </div>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">1. 时长与弹簧曲线对比</div>
          <div key={replayKey} className="space-y-2.5">
            {durationRows.map((row) => (
              <div key={row.name} className="grid grid-cols-[140px_1fr_180px] items-center gap-3">
                <div>
                  <div className="font-mono font-medium text-[var(--foreground)]">{row.name}</div>
                  <div className="text-[10px] text-[var(--muted-foreground)]">{row.value}</div>
                </div>
                <div className="relative h-6 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--muted)]/30 p-1">
                  <motion.div
                    initial={{ x: 0 }}
                    animate={{ x: 220 }}
                    transition={row.transition}
                    className="h-4 w-8 rounded bg-[var(--primary)]"
                  />
                </div>
                <div className="text-[11px] text-[var(--muted-foreground)]">{row.note}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">2. 状态语义色 Token（零硬编码）</div>
          <div className="grid grid-cols-4 gap-2">
            {semanticTokens.map((item) => (
              <div
                key={item.token}
                className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5"
              >
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full"
                  style={{ backgroundColor: `var(${item.token})` }}
                />
                <div>
                  <div className="font-medium text-[var(--foreground)]">{item.label}</div>
                  <div className="font-mono text-[10px] text-[var(--muted-foreground)]">{item.token}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </MotionConfig>
  );
}

const meta: Meta<typeof MotionTokensShowcase> = {
  title: 'Foundations/Motion Tokens',
  component: MotionTokensShowcase,
};

export default meta;
type Story = StoryObj<typeof MotionTokensShowcase>;

export const Default: Story = {};
