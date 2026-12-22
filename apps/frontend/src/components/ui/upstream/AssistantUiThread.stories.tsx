import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  type ChatModelAdapter,
  type ThreadMessageLike,
} from '@assistant-ui/react';
import { Thread, type ThreadComponents } from './assistant-ui/elements/thread.aui';

/**
 * 官方 assistant-ui Thread 原样运行基准（Storybook 测试资产）。
 * 锁定基线：@assistant-ui/react 0.15.45；registry 快照 registry-2026-12（radix 变体）。
 * 该文件只用于验证上游基线与扩展插槽，不得作为业务数据来源。
 */
const OFFICIAL_BASELINE_MESSAGES: readonly ThreadMessageLike[] = [
  {
    id: 'official-baseline-user',
    role: 'user',
    content: [{ type: 'text', text: '用一句话解释多 Agent 协作。' }],
  },
  {
    id: 'official-baseline-assistant',
    role: 'assistant',
    content: [
      {
        type: 'text',
        text: '多 Agent 协作由主 Agent 拆分任务，专职 Agent 并行处理后汇总结果。',
      },
    ],
  },
];

const baselineAdapter: ChatModelAdapter = {
  async run({ messages }) {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    const lastText = lastUser?.content.find((part) => part.type === 'text');
    const echoed = lastText && lastText.type === 'text' ? lastText.text : '';
    return {
      content: [
        {
          type: 'text',
          text: `官方 Thread 基准回复（历史 ${messages.length} 条消息）${echoed ? `：${echoed}` : ''}`,
        },
      ],
    };
  },
};

function OfficialThreadFrame({
  messages,
  components,
}: {
  messages: readonly ThreadMessageLike[];
  components?: ThreadComponents;
}) {
  const runtime = useLocalRuntime(baselineAdapter, { initialMessages: messages });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="h-[640px] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)]">
        <Thread components={components} />
      </div>
    </AssistantRuntimeProvider>
  );
}

const slotComponents: ThreadComponents = {
  Welcome: () => (
    <div data-testid="aui-slot-welcome" className="py-12 text-center text-sm">
      自定义 Welcome 插槽
    </div>
  ),
  AssistantMessage: () => (
    <div
      data-testid="aui-slot-assistant-message"
      className="rounded-md border border-[var(--border)] p-3 text-sm"
    >
      自定义 AssistantMessage 插槽
    </div>
  ),
  ComposerExtra: () => (
    <span data-testid="aui-slot-composer-extra" className="text-xs text-[var(--muted-foreground)]">
      ComposerExtra 插槽
    </span>
  ),
};

const meta: Meta = {
  title: 'Upstream/assistant-ui/Thread Baseline',
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;
type Story = StoryObj;

export const OfficialThreadConversation: Story = {
  render: () => <OfficialThreadFrame messages={OFFICIAL_BASELINE_MESSAGES} />,
};

export const OfficialThreadEmpty: Story = {
  render: () => <OfficialThreadFrame messages={[]} />,
};

export const OfficialThreadExtensionSlots: Story = {
  render: () => (
    <OfficialThreadFrame messages={OFFICIAL_BASELINE_MESSAGES} components={slotComponents} />
  ),
};
