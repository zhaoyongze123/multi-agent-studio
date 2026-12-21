import { HelpCircle, Send } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { ClarificationPromptSpec } from './chat-utils';

export interface ClarificationPromptCardProps {
  spec: ClarificationPromptSpec;
  disabled?: boolean;
  onSubmit: (values: Record<string, string>) => void;
  className?: string;
}

export function ClarificationPromptCard({
  spec,
  disabled = false,
  onSubmit,
  className,
}: ClarificationPromptCardProps) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of spec.fields) {
      initial[f.key] = '';
    }
    return initial;
  });

  const canSubmit = spec.fields.every((f) => (values[f.key] ?? '').trim().length > 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || disabled) return;
    const cleaned: Record<string, string> = {};
    for (const f of spec.fields) {
      cleaned[f.key] = (values[f.key] ?? '').trim();
    }
    onSubmit(cleaned);
  };

  return (
    <form
      onSubmit={handleSubmit}
      data-testid="clarification-prompt-card"
      className={cn(
        'mt-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs',
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[var(--foreground)]">{spec.title}</div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            {spec.description}
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2.5">
        {spec.fields.map((field) => (
          <div key={field.key} className="space-y-1.5">
            <label
              htmlFor={`clarify-${field.key}`}
              className="block text-[11px] font-medium text-[var(--foreground)]"
            >
              {field.label}
            </label>
            {field.presets && field.presets.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {field.presets.map((preset) => {
                  const selected = values[field.key] === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setValues((prev) => ({ ...prev, [field.key]: preset }));
                        if (spec.fields.length === 1) {
                          onSubmit({ [field.key]: preset });
                        }
                      }}
                      data-testid={`clarify-preset-${preset}`}
                      className={cn(
                        'rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                        selected
                          ? 'border-[var(--primary)] bg-[var(--accent)] text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:border-[var(--primary)]/60 hover:bg-[var(--accent)]',
                      )}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <Input
              id={`clarify-${field.key}`}
              value={values[field.key] ?? ''}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
              }
              placeholder={field.placeholder}
              disabled={disabled}
              className="h-8 text-xs"
            />
          </div>
        ))}
      </div>

      <div className="mt-3 flex justify-end">
        <Button
          type="submit"
          size="sm"
          disabled={!canSubmit || disabled}
          className="h-7 gap-1.5 text-xs"
          data-testid="clarify-submit-btn"
        >
          <Send className="h-3 w-3" />
          提交并继续
        </Button>
      </div>
    </form>
  );
}
