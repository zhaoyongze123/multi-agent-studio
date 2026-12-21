import { SelectionToolbarPrimitive } from '@assistant-ui/react';
import {
  Expand,
  Languages,
  Lightbulb,
  ListChecks,
  PenLine,
  Quote as QuoteIcon,
  type LucideIcon,
} from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { MessageIntent } from '@studio/contracts';
import { ConversationWorkspaceContext } from './MessageRows';

const QUICK_ACTIONS: Array<{
  key: string;
  label: string;
  intent: MessageIntent;
  prompt: string;
  Icon: LucideIcon;
}> = [
  { key: 'explain', label: '解释', intent: 'explain', prompt: '请解释这段内容', Icon: Lightbulb },
  { key: 'summarize', label: '总结', intent: 'summarize', prompt: '请总结这段内容', Icon: ListChecks },
  { key: 'translate', label: '翻译', intent: 'translate', prompt: '请翻译这段内容', Icon: Languages },
  { key: 'rewrite', label: '改写', intent: 'rewrite', prompt: '请改写这段内容', Icon: PenLine },
  { key: 'expand', label: '扩写', intent: 'rewrite', prompt: '请扩写这段内容', Icon: Expand },
];

/** 点击工具栏时读取仍处于选中状态的文本与所属消息（Root 已校验单消息与可选区） */
function readActiveSelection(): { text: string; messageId: string } | null {
  if (typeof window === 'undefined') return null;
  const selection = window.getSelection();
  const text = selection?.toString().trim() ?? '';
  if (!selection || !text) return null;
  const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const node = range?.startContainer ?? selection.anchorNode;
  const element = node instanceof Element ? node : (node?.parentElement ?? null);
  const messageId =
    element?.closest('[data-message-id]')?.getAttribute('data-message-id') ?? '';
  if (!messageId) return null;
  return { text, messageId };
}

export function MessageSelectionToolbar() {
  const ctx = useContext(ConversationWorkspaceContext);
  const [acting, setActing] = useState(false);

  // Escape 关闭划选工具栏：清除选区即可让 SelectionToolbarPrimitive.Root 收起
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!document.querySelector('[data-testid="selection-toolbar"]')) return;
      window.getSelection()?.removeAllRanges();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!ctx) return null;

  const handleQuoteClick = () => {
    // SelectionToolbarPrimitive.Quote 内部会在同一次点击中写入 quote 并清空选区；
    // 输入框内直接出现引用卡片本身就是成功反馈，同时将焦点移入输入框以便继续输入。
    requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('[data-testid="chat-input"]')?.focus();
    });
  };

  const handleQuickAction = (action: (typeof QUICK_ACTIONS)[number]) => {
    if (acting || ctx.isBusy || ctx.isReadOnlyApp) return;
    const selection = readActiveSelection();
    if (!selection) {
      toast.info('未读取到选中内容，请重新划选后再试');
      return;
    }
    window.getSelection()?.removeAllRanges();
    setActing(true);
    void ctx
      .onSelectionAction(action.intent, {
        text: selection.text,
        messageId: selection.messageId,
        prompt: action.prompt,
      })
      .finally(() => setActing(false));
  };

  const actionButtonClass =
    'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-40';

  return (
    <SelectionToolbarPrimitive.Root
      data-testid="selection-toolbar"
      className="flex max-w-[calc(100vw-16px)] flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-1 py-1 shadow-lg"
    >
      <SelectionToolbarPrimitive.Quote
        data-testid="selection-action-quote"
        title="引用选中内容（不会自动发送）"
        aria-label="引用选中内容"
        onClick={handleQuoteClick}
        className={actionButtonClass}
      >
        <QuoteIcon className="h-3 w-3" />
        引用
      </SelectionToolbarPrimitive.Quote>
      {QUICK_ACTIONS.map((action) => (
        <button
          key={action.key}
          type="button"
          data-testid={`selection-action-${action.key}`}
          title={`${action.label}选中内容`}
          aria-label={`${action.label}选中内容`}
          disabled={acting || ctx.isBusy || ctx.isReadOnlyApp}
          onClick={() => handleQuickAction(action)}
          className={actionButtonClass}
        >
          <action.Icon className="h-3 w-3" />
          {action.label}
        </button>
      ))}
    </SelectionToolbarPrimitive.Root>
  );
}
