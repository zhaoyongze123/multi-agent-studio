import { BrainCircuit, Cloud, Cpu, Server, Sparkles } from 'lucide-react';
import type { ModelProviderProtocol } from '@studio/contracts';

/** 供应商 Logo 轻量标识：按协议映射 Lucide 图标，不引入外部图片资源 */
export function ProviderBrandMark({
  protocol,
  name,
  size = 'md',
}: {
  protocol: ModelProviderProtocol;
  name: string;
  size?: 'sm' | 'md';
}) {
  const Icon =
    protocol === 'deepseek'
      ? Sparkles
      : protocol === 'openai'
        ? BrainCircuit
        : protocol === 'anthropic'
          ? Cloud
          : protocol === 'google'
            ? Cloud
            : Server;
  const dims = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-9 w-9 rounded-xl';
  return (
    <span
      aria-label={`${name} Logo`}
      className={`flex ${dims} shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--muted)] text-[var(--primary)]`}
    >
      <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
    </span>
  );
}

export const PROVIDER_PROTOCOL_LABELS: Record<ModelProviderProtocol, string> = {
  'openai-compatible': 'OpenAI 兼容',
  deepseek: 'DeepSeek',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google Gemini',
};

export { Cpu };
