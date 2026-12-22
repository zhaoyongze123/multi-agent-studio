import { SelectionToolbarPrimitive } from '@assistant-ui/react';
import { Quote as QuoteIcon } from 'lucide-react';
import { useContext, useEffect } from 'react';
import { motion } from 'motion/react';
import { StudioMessageContext } from '@/applications/chat/extensions/message/MessageContext';

/**
 * 划选工具栏（产品收敛版）：
 * 仅保留唯一「引用追问」入口，由用户自行决定后续提问意图（解释/总结/翻译等）。
 */
export function MessageSelectionToolbar() {
  const ctx = useContext(StudioMessageContext);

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

  if (!ctx || ctx.isReadOnlyApp) return null;

  const handleQuoteClick = () => {
    // SelectionToolbarPrimitive.Quote 内部会在同一次点击中写入 quote 并清空选区；
    // 输入框内直接出现引用卡片本身就是成功反馈，同时将焦点移入输入框以便继续输入。
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLTextAreaElement>(
          '[aria-label="Message input"], .aui-composer-input, [data-testid="chat-input"]',
        )
        ?.focus();
    });
  };

  return (
    <SelectionToolbarPrimitive.Root
      data-testid="selection-toolbar"
      className="flex max-w-[calc(100vw-16px)] items-center rounded-lg border border-[var(--border)] bg-[var(--card)] px-1 py-1 shadow-lg"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 2 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      >
        <SelectionToolbarPrimitive.Quote
          data-testid="selection-action-quote"
          title="引用选中内容进行追问（不会自动发送）"
          aria-label="引用追问"
          onClick={handleQuoteClick}
          className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-40"
        >
          <QuoteIcon className="h-3 w-3 text-[var(--primary)]" />
          引用追问
        </SelectionToolbarPrimitive.Quote>
      </motion.div>
    </SelectionToolbarPrimitive.Root>
  );
}
