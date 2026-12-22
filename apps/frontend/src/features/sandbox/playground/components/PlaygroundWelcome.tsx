import { useContext } from 'react';
import { useAui } from '@assistant-ui/react';
import { ResourceAvatar } from '@/components/composite/ResourceAvatar';
import { Button } from '@/components/ui/button';
import { PlaygroundChatContext } from './PlaygroundChatContext';

export function PlaygroundWelcome() {
  const ctx = useContext(PlaygroundChatContext);
  const aui = useAui();
  const agentName = ctx?.agentName ?? 'Agent Playground';
  const prompts = ctx?.welcomePrompts ?? [];
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center gap-3 py-12 text-center">
      <ResourceAvatar
        avatar={ctx?.agentAvatar}
        name={agentName}
        fallbackIcon="sparkles"
        size="xl"
      />
      <div className="space-y-1">
        <div className="text-sm font-medium text-[var(--foreground)]">{agentName}</div>
        <p className="text-xs text-[var(--muted-foreground)]">
          {ctx?.welcomeDescription ||
            '在此直接测试单个 Agent 的系统提示词、Markdown Skills 加载与授权工具调用。'}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        {prompts.map((prompt) => (
          <Button
            key={prompt}
            type="button"
            variant="outline"
            size="sm"
            className="h-auto whitespace-normal py-1.5 text-left text-xs"
            onClick={() => aui.composer().setText(prompt)}
          >
            {prompt}
          </Button>
        ))}
      </div>
    </div>
  );
}
