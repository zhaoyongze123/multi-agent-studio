import type { Meta, StoryObj } from '@storybook/react-vite';
import { MotionConfig } from 'motion/react';
import { useRef, useState } from 'react';
import { BorderTrail } from '@/components/ui/upstream/motion-primitives/border-trail';
import { ScrollProgress } from '@/components/ui/upstream/motion-primitives/scroll-progress';
import { AnimatedSegmentedTabs, ExpandableSection, ProcessingStatusLine } from '../../components/patterns/index.ts';
import { Button } from '../../components/ui/button.tsx';

function AgentWorkbenchProductPatterns() {
  const [running, setRunning] = useState(true);
  const [reducedMode, setReducedMode] = useState<'user' | 'always'>('user');
  const [activeTab, setActiveTab] = useState('report');
  const docRef = useRef<HTMLDivElement | null>(null);

  return (
    <MotionConfig reducedMotion={reducedMode}>
      <div className="max-w-3xl space-y-5 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-4 py-2.5">
          <div>
            <div className="font-semibold text-[var(--foreground)]">
              Product Patterns · Multi-Agent Studio 真实业务场景组合
            </div>
            <div className="text-[11px] text-[var(--muted-foreground)]">
              验证：SSE 状态驱动收敛、终态静止、Reduced Motion 与多组件协同
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={running ? 'default' : 'outline'}
              onClick={() => setRunning((r) => !r)}
            >
              {running ? '模拟：执行中 (Running)' : '模拟：已完成 (Terminal)'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={reducedMode === 'always' ? 'default' : 'outline'}
              onClick={() => setReducedMode((m) => (m === 'user' ? 'always' : 'user'))}
            >
              {reducedMode === 'always' ? 'Reduced Motion: ON' : 'Reduced Motion: OFF'}
            </Button>
          </div>
        </div>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            场景 1：Streaming Agent Collaboration（对话流实时状态 + 活跃子 Agent + 工具折叠）
          </div>
          <ProcessingStatusLine
            label={running ? '正在调用工具' : '已完成'}
            detail="财务对账 Agent · 核算差异率"
            active={running}
            durationMs={running ? 14_000 : 19_200}
          />
          <div className="relative overflow-hidden rounded-lg border border-[var(--border)] p-3">
            {running && <BorderTrail size={80} />}
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--foreground)]">
                子 Agent：异常台账核查
              </span>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                {running ? '执行中（BorderTrail 激活）' : '已收敛（终态静止）'}
              </span>
            </div>
            <div className="mt-2">
              <ExpandableSection
                title="查询 ERP 出库单"
                trailing={<span className="font-mono tabular-nums">420ms</span>}
              >
                <div className="ml-2 mt-1 rounded border border-[var(--border)] bg-[var(--muted)]/30 p-2 font-mono text-[11px]">
                  matchedRows: 128, mismatchCount: 4
                </div>
              </ExpandableSection>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="font-semibold text-[var(--foreground)]">
            场景 2：Artifact Side Workspace（侧边工作区 Tab 联动 + 长文档阅读进度）
          </div>
          <AnimatedSegmentedTabs
            layoutGroupId="product-pattern-workspace"
            value={activeTab}
            onValueChange={setActiveTab}
            items={[
              {
                id: 'overview',
                label: '概览',
                content: (
                  <div className="rounded-md border border-[var(--border)] p-3 text-[var(--muted-foreground)]">
                    本次共处理 2 个附件，生成 1 份核算简报。
                  </div>
                ),
              },
              {
                id: 'report',
                label: '产物报告',
                content: (
                  <div
                    ref={docRef}
                    className="relative h-28 overflow-y-auto rounded-md border border-[var(--border)]"
                  >
                    <ScrollProgress containerRef={docRef} className="sticky top-0 z-10" />
                    <div className="space-y-2 p-3 text-[var(--muted-foreground)]">
                      <p className="font-medium text-[var(--foreground)]">Q4 出库与开票差异核对简报</p>
                      <p>1. 实发数量合计 320 箱，开票数量合计 300 箱。</p>
                      <p>2. 差异主要集中在 2026-12 华东仓调拨批次。</p>
                      <p>3. 建议人工复核 4 笔异常单据后归档。</p>
                      <p>4. 全部审计轨迹已同步保存至执行记录。</p>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </section>
      </div>
    </MotionConfig>
  );
}

const meta: Meta<typeof AgentWorkbenchProductPatterns> = {
  title: 'Product Patterns/Agent Workbench',
  component: AgentWorkbenchProductPatterns,
};

export default meta;
type Story = StoryObj<typeof AgentWorkbenchProductPatterns>;

export const StreamingAgentCollaboration: Story = {};
