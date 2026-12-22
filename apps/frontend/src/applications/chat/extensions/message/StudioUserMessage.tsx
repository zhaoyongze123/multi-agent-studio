import { useContext } from 'react';
import { MessagePrimitive, useAuiState } from '@assistant-ui/react';
import { Paperclip } from 'lucide-react';
import { readPersistedMessageQuote } from '@/features/conversation/conversation-helpers';
import { SentQuoteBlock } from '@/features/conversation/QuoteBlocks';
import { StudioMessageContext } from './MessageContext';

export function StudioUserMessage() {
  const ctx = useContext(StudioMessageContext);
  const msgId = useAuiState((s) => s.message.id);
  const msg = ctx?.messageById.get(msgId);
  const quote = msg ? readPersistedMessageQuote(msg) : null;
  const attachments = msg?.attachments ?? [];

  return (
    <MessagePrimitive.Root
      data-message-id={msgId}
      data-aui-quote-selectable="false"
      className="mx-auto grid w-full max-w-(--thread-max-width) auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] gap-y-2 px-2 py-3 [&>*]:col-start-2"
    >
      <div className="col-start-2 flex max-w-full flex-col items-end gap-2">
        {quote && (
          <SentQuoteBlock
            text={quote.text}
            sourceMessageId={quote.messageId}
            onLocate={(sourceId) => ctx?.onLocateMessage(sourceId)}
            className="max-w-md"
          />
        )}
        <div className="bg-muted text-foreground rounded-2xl px-4 py-2.5 text-sm break-words">
          <MessagePrimitive.Parts />
        </div>
        {attachments.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                data-testid={`msg-attachment-${att.id}`}
                onClick={() => ctx?.onOpenAttachmentTab(att)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--accent)]"
              >
                <Paperclip className="h-3 w-3 text-[var(--muted-foreground)]" />
                <span className="max-w-[180px] truncate">{att.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </MessagePrimitive.Root>
  );
}
