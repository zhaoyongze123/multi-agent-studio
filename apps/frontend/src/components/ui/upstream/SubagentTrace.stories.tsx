import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  LoaderCircleIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Bubble, BubbleContent } from './bubble';
import { CodeBlock, CodeBlockContent } from './code-block';
import { Message, MessageContent } from './message';
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from './trace';

/**
 * Verbatim Official shadcn/ui AI Elements Subagent Demo
 * Source: https://ui.shadcn.com/docs/ai-elements/radix/subagent.md
 */
const OFFICIAL_STEPS = [
  {
    command: 'grep -rn cacheKey scripts',
    stdout: 'scripts/optimize-images.ts:14:  const cacheKey = process.env.COMMIT_SHA',
  },
  {
    command: 'sed -n 13,15p scripts/optimize-images.ts',
    stdout:
      'const cacheDir = ".next/cache/images"\nconst cacheKey = process.env.COMMIT_SHA\nconst cached = await restoreCache(cacheDir, cacheKey)',
  },
  {
    command: 'ls public/images | wc -l',
    stdout: '1240',
  },
];

const OFFICIAL_REPORT =
  'The cache is keyed on the commit SHA, so every deploy misses it and optimizes all 1,240 images again.';

const OFFICIAL_ANSWER =
  'Image optimization reruns because its cache is keyed on the commit SHA, which changes on every deploy. Key the cache on a hash of public/images instead, and unchanged images will be skipped.';

function OfficialStepRow({
  command,
  stdout,
  done,
  running,
}: {
  command: string;
  stdout?: string;
  done: boolean;
  running: boolean;
}) {
  if (done) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <CircleCheckIcon />
            </TraceIcon>
            <TraceTitle>Ran {command}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm">
            <CodeBlockContent wrap className="max-h-64">
              {stdout}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    );
  }

  return (
    <TraceLine status={running ? 'running' : 'error'}>
      <TraceIcon>
        {running ? (
          <LoaderCircleIcon className="animate-spin" />
        ) : (
          <CircleAlertIcon />
        )}
      </TraceIcon>
      <TraceTitle>
        {running ? 'Running' : 'Failed to run'} {command}
      </TraceTitle>
    </TraceLine>
  );
}

function VerbatimSubagentDemo() {
  const [completedCount, setCompletedCount] = React.useState(OFFICIAL_STEPS.length);
  const [replaying, setReplaying] = React.useState(false);

  React.useEffect(() => {
    if (!replaying) return;
    if (completedCount >= OFFICIAL_STEPS.length) {
      const doneTimer = setTimeout(() => setReplaying(false), 400);
      return () => clearTimeout(doneTimer);
    }
    const timer = setTimeout(() => {
      setCompletedCount((prev) => prev + 1);
    }, 900);
    return () => clearTimeout(timer);
  }, [replaying, completedCount]);

  const done = !replaying && completedCount >= OFFICIAL_STEPS.length;
  const visibleSteps = OFFICIAL_STEPS.slice(0, Math.min(completedCount + (replaying ? 1 : 0), OFFICIAL_STEPS.length));

  return (
    <div className="mx-auto flex min-h-72 w-full max-w-sm flex-col gap-4 py-6 text-sm">
      <Message align="end">
        <MessageContent>
          <Bubble align="end" variant="muted">
            <BubbleContent>Why does image optimization rerun on every deploy?</BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>

      <Message>
        <MessageContent className="gap-4">
          <Trace>
            <TraceCollapsible defaultOpen>
              <TraceCollapsibleTrigger>
                <TraceLine status={done ? undefined : 'running'}>
                  <TraceIcon>
                    {done ? (
                      <CircleCheckIcon />
                    ) : (
                      <LoaderCircleIcon className="animate-spin" />
                    )}
                  </TraceIcon>
                  <TraceTitle>
                    {done ? 'Ran' : 'Running'} the research subagent
                  </TraceTitle>
                </TraceLine>
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent className="flex flex-col gap-3">
                <Trace>
                  {visibleSteps.map((step, index) => (
                    <OfficialStepRow
                      key={step.command}
                      command={step.command}
                      stdout={step.stdout}
                      done={index < completedCount}
                      running={replaying && index === completedCount}
                    />
                  ))}
                </Trace>
                {done && <p>{OFFICIAL_REPORT}</p>}
              </TraceCollapsibleContent>
            </TraceCollapsible>
          </Trace>
          {done && <p>{OFFICIAL_ANSWER}</p>}
        </MessageContent>
      </Message>

      {!replaying && (
        <Button
          variant="outline"
          size="sm"
          className="mt-auto self-start"
          onClick={() => {
            setCompletedCount(0);
            setReplaying(true);
          }}
        >
          Replay
        </Button>
      )}
    </div>
  );
}

const meta: Meta = {
  title: 'Upstream/shadcn AI Elements/Subagent & Trace',
  parameters: {
    layout: 'centered',
  },
};

export default meta;
type Story = StoryObj;

export const OfficialSubagentDemo: Story = {
  render: () => <VerbatimSubagentDemo />,
};

export const OfficialSubagentRunning: Story = {
  render: () => (
    <Trace className="w-full max-w-sm">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine status="running">
            <TraceIcon>
              <LoaderCircleIcon className="animate-spin" />
            </TraceIcon>
            <TraceTitle>Running the research agent</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            <TraceLine>
              <TraceIcon>
                <CircleCheckIcon />
              </TraceIcon>
              <TraceTitle>Ran grep -rn cacheKey scripts</TraceTitle>
            </TraceLine>
            <TraceLine status="running">
              <TraceIcon>
                <LoaderCircleIcon className="animate-spin" />
              </TraceIcon>
              <TraceTitle>
                Running sed -n 13,15p scripts/optimize-images.ts
              </TraceTitle>
            </TraceLine>
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  ),
};

export const OfficialSubagentDetails: Story = {
  render: () => (
    <Trace className="w-full max-w-sm">
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <CircleCheckIcon />
            </TraceIcon>
            <TraceTitle>Ran the research agent</TraceTitle>
            <TraceDescription>48s</TraceDescription>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">anthropic/claude-sonnet-4.5</Badge>
            <Badge variant="outline" className="font-mono">
              runCommand
            </Badge>
          </div>
          <p>Find out why image optimization reruns on every deploy.</p>
          <Trace>
            <TraceLine>
              <TraceIcon>
                <CircleCheckIcon />
              </TraceIcon>
              <TraceTitle>Ran grep -rn cacheKey scripts</TraceTitle>
            </TraceLine>
            <TraceLine>
              <TraceIcon>
                <CircleCheckIcon />
              </TraceIcon>
              <TraceTitle>
                Ran sed -n 13,15p scripts/optimize-images.ts
              </TraceTitle>
            </TraceLine>
          </Trace>
          <p>The cache is keyed on the commit SHA.</p>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  ),
};
