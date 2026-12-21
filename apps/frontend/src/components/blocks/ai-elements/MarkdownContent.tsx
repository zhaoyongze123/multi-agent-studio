import {
  isValidElement,
  useMemo,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { Check, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { Streamdown } from 'streamdown';
import { cn } from '@/lib/utils';
import {
  bindInlineCitationLinks,
  CITE_HASH_PREFIX,
  type SourceCitationItem,
} from './chat-utils';
import { InlineCitationBadge } from './ResourceReferenceChip';

const COLLAPSE_LINE_THRESHOLD = 18;

function extractCodeTextAndLang(children: ReactNode): { text: string; lang: string } {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const className = children.props?.className ?? '';
    const langMatch = className.match(/language-([a-zA-Z0-9_-]+)/);
    const raw = children.props?.children;
    const text = Array.isArray(raw) ? raw.join('') : typeof raw === 'string' ? raw : '';
    return { text, lang: langMatch?.[1] ?? 'text' };
  }
  return { text: typeof children === 'string' ? children : '', lang: 'text' };
}

function CodeBlockWrapper({
  children,
  className,
  ...rest
}: ComponentPropsWithoutRef<'pre'>) {
  const { text, lang } = extractCodeTextAndLang(children);
  const [copied, setCopied] = useState(false);
  const lineCount = text ? text.split('\n').length : 0;
  const isLong = lineCount > COLLAPSE_LINE_THRESHOLD;
  const [collapsed, setCollapsed] = useState(isLong);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--card)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--muted)]/40 px-3 py-1 text-[11px] text-[var(--muted-foreground)]">
        <span className="font-mono uppercase">{lang}</span>
        <div className="flex items-center gap-2">
          {isLong && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-[var(--foreground)]"
            >
              {collapsed ? (
                <>
                  <ChevronDown className="h-3 w-3" />
                  展开 ({lineCount} 行)
                </>
              ) : (
                <>
                  <ChevronUp className="h-3 w-3" />
                  收起
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 hover:text-[var(--foreground)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                已复制
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                复制
              </>
            )}
          </button>
        </div>
      </div>
      <pre
        {...rest}
        className={cn(
          'overflow-x-auto p-3 text-xs leading-relaxed',
          collapsed && 'max-h-[260px] overflow-y-hidden',
          className,
        )}
      >
        {children}
      </pre>
    </div>
  );
}

export type MarkdownTypographyVariant = 'chat' | 'side-doc' | 'fullscreen-doc';

const TYPOGRAPHY_STYLES: Record<
  MarkdownTypographyVariant,
  {
    container: string;
    h1: string;
    h2: string;
    h3: string;
    p: string;
    list: string;
    blockquote: string;
  }
> = {
  chat: {
    container: 'text-[15px] leading-[1.7]',
    h1: 'mb-2 mt-3 text-[22px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    h2: 'mb-1.5 mt-2.5 text-[19px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    h3: 'mb-1 mt-2 text-[17px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    p: 'my-1.5 leading-[1.7] first:mt-0 last:mb-0',
    list: 'my-1.5 space-y-1 pl-5',
    blockquote:
      'my-2 border-l-2 border-[var(--border)] pl-3 text-[var(--muted-foreground)]',
  },
  'side-doc': {
    container: 'text-[14px] leading-[1.65]',
    h1: 'mb-2 mt-3 text-[22px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    h2: 'mb-1.5 mt-2.5 text-[19px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    h3: 'mb-1 mt-2 text-[17px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    p: 'my-1.5 leading-[1.65] first:mt-0 last:mb-0',
    list: 'my-1.5 space-y-1 pl-5',
    blockquote:
      'my-2 border-l-2 border-[var(--border)] pl-3 text-[var(--muted-foreground)]',
  },
  'fullscreen-doc': {
    container: 'text-[16px] leading-[1.75]',
    h1: 'mb-3 mt-4 text-[28px] font-semibold leading-tight tracking-tight text-[var(--foreground)] first:mt-0',
    h2: 'mb-2 mt-3.5 text-[23px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    h3: 'mb-1.5 mt-2.5 text-[19px] font-semibold leading-snug tracking-tight text-[var(--foreground)] first:mt-0',
    p: 'my-2 leading-[1.75] first:mt-0 last:mb-0',
    list: 'my-2 space-y-1.5 pl-5',
    blockquote:
      'my-2.5 border-l-2 border-[var(--border)] pl-3.5 text-[var(--muted-foreground)]',
  },
};

/**
 * 业务容器仅负责基础字号、行高、内联引用绑定、代码块交互增强与宽表格横向滚动。
 */
export function MarkdownContent({
  content,
  variant = 'chat',
  isAnimating = false,
  citations,
  hoveredCitationIndex = null,
  onHoverCitation,
  leadConclusion = false,
  onSelectCitation,
  onDownloadArtifact,
  onOpenTopology,
  onAskCitation,
  className,
}: {
  content: string;
  variant?: MarkdownTypographyVariant;
  isAnimating?: boolean;
  citations?: SourceCitationItem[];
  hoveredCitationIndex?: number | null;
  onHoverCitation?: (index: number | null) => void;
  leadConclusion?: boolean;
  onSelectCitation?: (citation: SourceCitationItem) => void;
  onDownloadArtifact?: (citation: SourceCitationItem) => void;
  onOpenTopology?: (runId: string) => void;
  onAskCitation?: (citation: SourceCitationItem) => void;
  className?: string;
}) {
  const citationMap = useMemo(() => {
    const map = new Map<number, SourceCitationItem>();
    for (const c of citations ?? []) {
      map.set(c.index, c);
    }
    return map;
  }, [citations]);

  const renderedContent = useMemo(() => {
    const normalized =
      leadConclusion && /^\*\*([^*\n]{2,48})\*\*\s*(?:\r?\n|$)/.test(content.trimStart())
        ? content.trimStart().replace(/^\*\*([^*\n]{2,48})\*\*/, '## $1')
        : content;
    return citations && citations.length > 0
      ? bindInlineCitationLinks(normalized, citations)
      : normalized;
  }, [content, citations, leadConclusion]);

  const typo = TYPOGRAPHY_STYLES[variant];

  const components = useMemo(() => {
    const baseComponents = {
      h1: ({ children, ...rest }: ComponentPropsWithoutRef<'h1'>) => (
        <h1 {...rest} className={typo.h1}>
          {children}
        </h1>
      ),
      h2: ({ children, ...rest }: ComponentPropsWithoutRef<'h2'>) => (
        <h2 {...rest} className={typo.h2}>
          {children}
        </h2>
      ),
      h3: ({ children, ...rest }: ComponentPropsWithoutRef<'h3'>) => (
        <h3 {...rest} className={typo.h3}>
          {children}
        </h3>
      ),
      p: ({ children, ...rest }: ComponentPropsWithoutRef<'p'>) => (
        <p {...rest} className={typo.p}>
          {children}
        </p>
      ),
      ul: ({ children, ...rest }: ComponentPropsWithoutRef<'ul'>) => (
        <ul {...rest} className={cn('list-disc', typo.list)}>
          {children}
        </ul>
      ),
      ol: ({ children, ...rest }: ComponentPropsWithoutRef<'ol'>) => (
        <ol {...rest} className={cn('list-decimal', typo.list)}>
          {children}
        </ol>
      ),
      blockquote: ({ children, ...rest }: ComponentPropsWithoutRef<'blockquote'>) => (
        <blockquote {...rest} className={typo.blockquote}>
          {children}
        </blockquote>
      ),
      pre: CodeBlockWrapper,
      // 表格保留 Streamdown 原生渲染，复用其表格复制/下载/全屏操作栏，不手搓覆盖组件
    };
    if (citationMap.size === 0) return baseComponents;
    return {
      ...baseComponents,
      a: ({ href, children, ...rest }: ComponentPropsWithoutRef<'a'>) => {
        if (typeof href === 'string' && href.startsWith(CITE_HASH_PREFIX)) {
          const idx = Number(href.slice(CITE_HASH_PREFIX.length));
          const citation = citationMap.get(idx);
          if (citation) {
            return (
              <InlineCitationBadge
                citation={citation}
                highlighted={hoveredCitationIndex === citation.index}
                onHoverChange={(h) => onHoverCitation?.(h ? citation.index : null)}
                onSelect={onSelectCitation}
                onDownloadArtifact={onDownloadArtifact}
                onOpenTopology={onOpenTopology}
                onAskCitation={onAskCitation}
              />
            );
          }
        }
        return (
          <a href={href} {...rest}>
            {children}
          </a>
        );
      },
    };
  }, [
    typo,
    citationMap,
    hoveredCitationIndex,
    onHoverCitation,
    onSelectCitation,
    onDownloadArtifact,
    onOpenTopology,
    onAskCitation,
  ]);

  return (
    <div
      data-typography-variant={variant}
      className={cn(
        'min-w-0 break-words text-[var(--foreground)] [overflow-wrap:anywhere]',
        typo.container,
        className,
      )}
    >
      <Streamdown isAnimating={isAnimating} components={components}>
        {renderedContent}
      </Streamdown>
    </div>
  );
}
