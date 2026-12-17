import { useRef, useState, type DragEvent } from 'react';
import { Paperclip, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { AttachmentChips, type AttachmentChipItem } from './AttachmentChips.tsx';

const SUPPORTED_EXTENSIONS = /\.(md|txt|json|csv|tsv|xml|yaml|yml|log)$/i;
const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export interface PromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  sending?: boolean;
  attachments: AttachmentChipItem[];
  uploading?: boolean;
  onUploadFiles: (files: FileList | File[]) => void;
  onRemoveAttachment: (id: string) => void;
  suggestions?: string[];
  onPickSuggestion?: (text: string) => void;
  placeholder?: string;
}

/**
 * AI Elements PromptInput: 集成文件选择、拖拽上传、附件预览/移除与快捷任务建议的统一输入框。
 */
export function PromptInput({
  value,
  onChange,
  onSend,
  sending = false,
  attachments,
  uploading = false,
  onUploadFiles,
  onRemoveAttachment,
  suggestions = [],
  onPickSuggestion,
  placeholder = '输入业务任务指令，可拖拽或点击回形针上传文件（Enter 发送，Shift+Enter 换行）...',
}: PromptInputProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  function validateAndUpload(files: FileList | File[]) {
    const valid: File[] = [];
    for (const file of Array.from(files)) {
      if (!SUPPORTED_EXTENSIONS.test(file.name)) {
        toast.error(`暂不支持二进制或非文本格式「${file.name}」，请上传 .md/.txt/.json/.csv/.yaml 文件`);
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(`文件「${file.name}」超过 2MB 限制`);
        continue;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      onUploadFiles(valid);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndUpload(e.dataTransfer.files);
    }
  }

  return (
    <div className="border-t border-[var(--border)] bg-[var(--card)] px-4 py-3">
      <div className="mx-auto w-full max-w-3xl space-y-2">
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onPickSuggestion?.(s)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--muted-foreground)] transition-colors hover:border-[var(--primary)]/50 hover:text-[var(--foreground)]"
              >
                <Sparkles className="h-3 w-3 text-[var(--primary)]" />
                {s}
              </button>
            ))}
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'rounded-xl border bg-[var(--background)] p-2 transition-colors',
            dragging ? 'border-[var(--primary)] bg-[var(--accent)]/30' : 'border-[var(--border)]',
          )}
        >
          {attachments.length > 0 && (
            <div className="mb-2 px-1">
              <AttachmentChips
                items={attachments}
                onRemove={onRemoveAttachment}
                testIdPrefix="composer-attachment"
              />
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.txt,.json,.csv,.tsv,.xml,.yaml,.yml,.log"
              data-testid="chat-file-input"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  validateAndUpload(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              title="上传附件"
              aria-label="上传附件"
              data-testid="chat-attach-btn"
              className="h-9 w-9 shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <Paperclip className="h-4 w-4" />
            </Button>

            <Textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  onSend();
                }
              }}
              placeholder={uploading ? '正在上传附件...' : placeholder}
              rows={2}
              data-testid="chat-input"
              className="min-h-[44px] flex-1 resize-none border-0 bg-transparent p-1.5 text-sm shadow-none focus-visible:ring-0"
            />

            <Button
              type="button"
              onClick={onSend}
              disabled={sending || uploading || !value.trim()}
              data-testid="chat-send-btn"
              className="h-9 shrink-0 gap-1.5 px-3.5"
            >
              <Send className="h-4 w-4" />
              发送
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
