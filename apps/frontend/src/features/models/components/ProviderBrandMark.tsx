import { useEffect, useState } from 'react';
import { Server } from 'lucide-react';
import type { ModelProviderProtocol } from '@studio/contracts';

/** 供应商 Logo：优先展示配置的品牌图片，加载失败或未配置时回退通用图标 */
export function ProviderBrandMark({
  name,
  logo,
  size = 'md',
}: {
  name: string;
  logo?: string | null;
  size?: 'sm' | 'md';
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);

  const dims = size === 'sm' ? 'size-7 rounded-lg' : 'size-9 rounded-xl';
  const showImage = Boolean(logo) && !failed;

  return (
    <span
      aria-label={`${name} Logo`}
      className={`flex ${dims} shrink-0 items-center justify-center overflow-hidden border border-border bg-muted`}
    >
      {showImage ? (
        <img
          src={logo ?? ''}
          alt={`${name} Logo`}
          className="size-full object-contain p-1"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <Server aria-hidden="true" className={size === 'sm' ? 'size-3.5' : 'size-4'} />
      )}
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
