import { Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { AnimatedBackground } from '@/components/ui/upstream/motion-primitives/animated-background';
import { Spotlight } from '@/components/ui/upstream/motion-primitives/spotlight';
import { TextEffect } from '@/components/ui/upstream/motion-primitives/text-effect';
import { TextRoll } from '@/components/ui/upstream/motion-primitives/text-roll';
import { useChatSlotContext } from './chat-slot-context';

export function ApplicationWelcome() {
  const {
    application,
    configuredSuggestions,
    isReadOnlyApp,
    sending,
    isMainAgentStreaming,
    onSendPlainMessage,
  } = useChatSlotContext();

  const welcomeDesc =
    application.welcomeMessage ||
    application.summary ||
    application.description ||
    '输入您的业务需求或上传任务文件，多智能体团队将协同处理并实时汇报进度。';

  return (
    <div
      data-testid="chat-welcome-screen"
      className="relative mx-auto mb-5 flex w-full max-w-xl flex-col items-center justify-center gap-4 overflow-hidden rounded-2xl px-4 py-6 text-center"
    >
      <Spotlight
        className="from-[var(--primary)]/12 via-[var(--primary)]/4 to-transparent blur-2xl"
        size={280}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10"
      >
        <ResourceAvatar
          avatar={application.avatar}
          name={application.name}
          fallbackIcon="layers"
          size="xl"
          data-testid="chat-welcome-avatar"
        />
      </motion.div>
      <div className="relative z-10 space-y-1.5">
        <TextEffect
          per={application.name.length > 10 ? 'line' : 'word'}
          preset="fade-in-blur"
          as="h2"
          className="text-lg font-semibold text-[var(--foreground)]"
        >
          {application.name}
        </TextEffect>
        <TextRoll className="text-[11px] font-medium text-[var(--primary)]">
          多智能体协作已就绪
        </TextRoll>
        <TextEffect
          per="line"
          preset="fade-in-blur"
          delay={0.08}
          as="p"
          className="text-xs leading-relaxed text-[var(--muted-foreground)] sm:text-sm"
        >
          {welcomeDesc}
        </TextEffect>
      </div>
      {!isReadOnlyApp && configuredSuggestions.length > 0 && (
        <div className="relative z-10 grid w-full grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
          <AnimatedBackground
            enableHover
            className="rounded-xl bg-[var(--accent)]/60"
            transition={{ type: 'spring', bounce: 0.2, duration: 0.3 }}
          >
            {configuredSuggestions.map((prompt) => (
              <button
                key={prompt}
                data-id={prompt}
                type="button"
                disabled={sending || isMainAgentStreaming}
                onClick={() => onSendPlainMessage(prompt)}
                className="flex w-full items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)]/90 px-3 py-2.5 text-left text-xs leading-snug text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/50 disabled:opacity-50"
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                <span className="line-clamp-2">{prompt}</span>
              </button>
            ))}
          </AnimatedBackground>
        </div>
      )}
    </div>
  );
}
