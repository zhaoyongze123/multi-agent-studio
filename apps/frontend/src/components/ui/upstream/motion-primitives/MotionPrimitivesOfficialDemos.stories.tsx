import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { AnimatedBackground } from './animated-background';
import { Dock, DockIcon, DockItem, DockLabel } from './dock';
import { GlowEffect } from './glow-effect';
import { InView } from './in-view';
import { Magnetic } from './magnetic';
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
} from './morphing-popover';
import ToolbarDynamic from './toolbar-dynamic';
import ToolbarExpandable from './toolbar-expandable';
import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogSubtitle,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from './morphing-dialog';
import { ProgressiveBlur } from './progressive-blur';
import { Spotlight } from './spotlight';
import { TextEffect } from './text-effect';
import { TextMorph } from './text-morph';
import { TextRoll } from './text-roll';
import { Tilt } from './tilt';
import { TransitionPanel } from './transition-panel';

const meta: Meta = {
  title: 'Upstream/Motion Primitives Official Demos',
  parameters: {
    layout: 'padded',
  },
};

export default meta;
type Story = StoryObj;

export const TiltAndSpotlightCards: Story = {
  render: () => (
    <div className="grid gap-6 md:grid-cols-2">
      <Tilt rotationFactor={8} isRevese>
        <div className="relative overflow-hidden rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
          <Spotlight
            className="from-zinc-900/15 via-zinc-900/5 to-transparent blur-2xl dark:from-zinc-100/20 dark:via-zinc-100/10"
            size={220}
          />
          <div className="relative z-10 space-y-2">
            <span className="inline-flex rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              Tilt + Spotlight (tilt-spotlight)
            </span>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Ghost in the Shell — Official Tilt Card
            </h3>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Move pointer over this card to inspect native 3D perspective tilt paired with spring-damped radial spotlight tracking.
            </p>
          </div>
        </div>
      </Tilt>

      <div className="relative overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <Spotlight
          className="from-blue-500/20 via-cyan-500/10 to-transparent blur-2xl"
          size={240}
        />
        <div className="relative z-10 space-y-2">
          <span className="inline-flex rounded-full bg-blue-500/10 px-2.5 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
            Spotlight Custom Color
          </span>
          <h3 className="text-lg font-semibold text-zinc-950 dark:text-zinc-50">
            Ambient Pointer Lighting
          </h3>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Pure radial spotlight without 3D tilt, suitable for welcome hero surfaces and featured entry cards.
          </p>
        </div>
      </div>
    </div>
  ),
};

export const MorphingDialogPreview: Story = {
  render: () => (
    <div className="flex flex-wrap gap-6">
      <MorphingDialog
        transition={{
          type: 'spring',
          bounce: 0.05,
          duration: 0.25,
        }}
      >
        <MorphingDialogTrigger
          style={{ borderRadius: '12px' }}
          className="flex max-w-[280px] flex-col overflow-hidden border border-zinc-950/10 bg-white text-left dark:border-zinc-50/10 dark:bg-zinc-900"
        >
          <div className="flex h-36 w-full items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-700 text-xs font-medium tracking-wider text-zinc-200 uppercase">
            EB27 · Studio Artifact Preview
          </div>
          <div className="flex grow flex-row items-end justify-between p-3">
            <div>
              <MorphingDialogTitle className="text-sm font-medium text-zinc-950 dark:text-zinc-50">
                EB27
              </MorphingDialogTitle>
              <MorphingDialogSubtitle className="text-xs text-zinc-600 dark:text-zinc-400">
                Edouard Wilfrid Buquet
              </MorphingDialogSubtitle>
            </div>
            <span className="rounded-lg border border-zinc-950/10 px-2 py-1 text-xs text-zinc-700 dark:border-zinc-50/10 dark:text-zinc-300">
              Expand
            </span>
          </div>
        </MorphingDialogTrigger>

        <MorphingDialogContainer>
          <MorphingDialogContent
            style={{ borderRadius: '24px' }}
            className="pointer-events-auto relative flex h-auto w-full flex-col overflow-hidden border border-zinc-950/10 bg-white sm:w-[500px] dark:border-zinc-50/10 dark:bg-zinc-900"
          >
            <div className="flex h-56 w-full items-center justify-center bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-700 text-sm font-medium tracking-wider text-zinc-100 uppercase">
              EB27 · Expanded Morphing Surface
            </div>
            <div className="p-6">
              <MorphingDialogTitle className="text-2xl text-zinc-950 dark:text-zinc-50">
                EB27
              </MorphingDialogTitle>
              <MorphingDialogSubtitle className="text-zinc-700 dark:text-zinc-400">
                Edouard Wilfrid Buquet
              </MorphingDialogSubtitle>
              <MorphingDialogDescription
                disableLayoutAnimation
                variants={{
                  initial: { opacity: 0, scale: 0.8, y: 100 },
                  animate: { opacity: 1, scale: 1, y: 0 },
                  exit: { opacity: 0, scale: 0.8, y: 100 },
                }}
              >
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                  Spatial continuity from card trigger to full dialog surface with spring physics, outside-click dismissal, and Escape support.
                </p>
              </MorphingDialogDescription>
            </div>
            <MorphingDialogClose className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" />
          </MorphingDialogContent>
        </MorphingDialogContainer>
      </MorphingDialog>
    </div>
  ),
};

export const AnimatedBackgroundNavAndTabs: Story = {
  render: function AnimatedBackgroundDemo() {
    const [activeTab, setActiveTab] = useState('Home');
    const [segment, setSegment] = useState('Day');
    const navItems = ['Home', 'About', 'Services', 'Contact'];
    const segments = ['Day', 'Week', 'Month', 'Year'];

    return (
      <div className="space-y-8">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-zinc-500 uppercase">
            Hover Shared Background (animated-tabs-hover)
          </p>
          <div className="inline-flex rounded-lg border border-zinc-200 p-1 dark:border-zinc-800">
            <AnimatedBackground
              defaultValue={activeTab}
              onValueChange={(value) => value && setActiveTab(value)}
              className="rounded-md bg-zinc-100 dark:bg-zinc-800"
              transition={{ type: 'spring', bounce: 0.2, duration: 0.3 }}
              enableHover
            >
              {navItems.map((tab) => (
                <button
                  key={tab}
                  data-id={tab}
                  type="button"
                  className="px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors data-[checked=true]:text-zinc-950 dark:text-zinc-300 dark:data-[checked=true]:text-zinc-50"
                >
                  {tab}
                </button>
              ))}
            </AnimatedBackground>
          </div>
          <p className="text-xs text-zinc-500">Selected: {activeTab}</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-zinc-500 uppercase">
            Click Segmented Control (segmented-control)
          </p>
          <div className="inline-flex rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
            <AnimatedBackground
              defaultValue={segment}
              onValueChange={(value) => value && setSegment(value)}
              className="rounded-md bg-white shadow-xs dark:bg-zinc-950"
              transition={{ ease: 'easeInOut', duration: 0.2 }}
            >
              {segments.map((item) => (
                <button
                  key={item}
                  data-id={item}
                  type="button"
                  className="px-3 py-1 text-xs font-medium text-zinc-600 transition-colors data-[checked=true]:text-zinc-950 dark:text-zinc-400 dark:data-[checked=true]:text-zinc-50"
                >
                  {item}
                </button>
              ))}
            </AnimatedBackground>
          </div>
          <p className="text-xs text-zinc-500">Active Segment: {segment}</p>
        </div>
      </div>
    );
  },
};

export const TypographyTextRollEffectMorph: Story = {
  render: function TypographyDemo() {
    const [morphText, setMorphText] = useState<'Continue' | 'Confirm'>('Continue');
    const [replayKey, setReplayKey] = useState(0);

    return (
      <div className="space-y-6 rounded-xl border border-zinc-200 p-6 dark:border-zinc-800">
        <div className="space-y-1">
          <p className="text-xs text-zinc-500">TextEffect (fade-in-blur · per word)</p>
          <TextEffect key={`effect-${replayKey}`} per="word" as="h2" preset="fade-in-blur" className="text-2xl font-semibold text-zinc-950 dark:text-zinc-50">
            Animate your ideas with motion-primitives
          </TextEffect>
        </div>

        <div className="space-y-1">
          <p className="text-xs text-zinc-500">TextRoll (3D flip characters)</p>
          <TextRoll key={`roll-${replayKey}`} className="text-xl font-medium text-zinc-800 dark:text-zinc-200">
            motion-primitives
          </TextRoll>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => setMorphText((prev) => (prev === 'Continue' ? 'Confirm' : 'Continue'))}
            className="inline-flex min-w-28 items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            <TextMorph>{morphText}</TextMorph>
          </button>

          <button
            type="button"
            onClick={() => setReplayKey((k) => k + 1)}
            className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Replay TextEffect & TextRoll
          </button>
        </div>
      </div>
    );
  },
};

export const TransitionPanelAndProgressiveBlur: Story = {
  render: function TransitionAndBlurDemo() {
    const [activeIndex, setActiveIndex] = useState(0);
    const items = [
      {
        title: 'Aesthetics',
        subtitle: 'Refining Visual Harmony',
        body: 'Explore the principles of motion aesthetics that enhance usability and spatial continuity across panels.',
      },
      {
        title: 'Art',
        subtitle: 'Narrative and Expression',
        body: 'Delve into how transition panels communicate state changes without jarring layout jumps.',
      },
      {
        title: 'Technique',
        subtitle: 'Mastering Motion Tools',
        body: 'Combine AnimatePresence with restrained spring or ease-out curves for responsive workspace switching.',
      },
    ];

    return (
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <div className="mb-4 flex space-x-2">
            {items.map((item, index) => (
              <button
                key={item.title}
                type="button"
                onClick={() => setActiveIndex(index)}
                className={`rounded-md px-3 py-1 text-sm font-medium transition-colors ${
                  activeIndex === index
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                }`}
              >
                {item.title}
              </button>
            ))}
          </div>

          <div className="overflow-hidden border-t border-zinc-200 dark:border-zinc-800">
            <TransitionPanel
              activeIndex={activeIndex}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              variants={{
                enter: { opacity: 0, y: -24, filter: 'blur(4px)' },
                center: { opacity: 1, y: 0, filter: 'blur(0px)' },
                exit: { opacity: 0, y: 24, filter: 'blur(4px)' },
              }}
            >
              {items.map((item) => (
                <div key={item.title} className="py-3">
                  <h4 className="mb-1 font-medium text-zinc-900 dark:text-zinc-100">{item.subtitle}</h4>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">{item.body}</p>
                </div>
              ))}
            </TransitionPanel>
          </div>
        </div>

        <div className="relative h-52 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <div className="h-full overflow-y-auto p-4 pb-16">
            <p className="mb-2 text-xs font-medium text-zinc-500 uppercase">
              ProgressiveBlur (bottom scroll edge)
            </p>
            {Array.from({ length: 10 }).map((_, idx) => (
              <p key={idx} className="mb-2 text-sm text-zinc-700 dark:text-zinc-300">
                Scrollable workspace item #{idx + 1} — progressive edge blur softens content truncation cleanly.
              </p>
            ))}
          </div>
          <ProgressiveBlur
            className="pointer-events-none absolute bottom-0 left-0 h-16 w-full"
            direction="bottom"
            blurIntensity={1}
          />
        </div>
      </div>
    );
  },
};

export const GlowEffectAndMagnetic: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-10 p-6">
      <div className="relative w-64">
        <GlowEffect
          colors={['#FF5733', '#33FF57', '#3357FF', '#F1C40F']}
          mode="colorShift"
          blur="soft"
          duration={3}
          scale={1.02}
        />
        <div className="relative rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            GlowEffect (colorShift)
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Soft ambient glow around featured agent/app entry.
          </p>
        </div>
      </div>

      <Magnetic intensity={0.2} actionArea="global" range={140}>
        <button
          type="button"
          className="rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900"
        >
          Magnetic Primary CTA
        </button>
      </Magnetic>
    </div>
  ),
};

export const InViewGrid: Story = {
  render: () => (
    <InView
      variants={{
        hidden: { opacity: 0 },
        visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
      }}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {['Agent Entry A', 'Agent Entry B', 'Agent Entry C'].map((label) => (
          <div
            key={label}
            className="rounded-xl border border-zinc-200 bg-white p-4 text-sm font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
          >
            {label}
          </div>
        ))}
      </div>
    </InView>
  ),
};

export const MorphingPopoverAndDock: Story = {
  render: () => (
    <div className="space-y-12 p-6">
      <div className="flex items-center gap-4">
        <MorphingPopover>
          <MorphingPopoverTrigger className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
            Citation Reference Preview
          </MorphingPopoverTrigger>
          <MorphingPopoverContent className="w-80 p-4 shadow-md">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Source Citation #1
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              MorphingPopover expands continuously from the trigger badge without losing spatial anchor.
            </p>
          </MorphingPopoverContent>
        </MorphingPopover>
      </div>

      <div>
        <Dock className="items-end pb-2" magnification={56} distance={100} panelHeight={48}>
          {['Copy', 'Retry', 'Like', 'Share'].map((label) => (
            <DockItem key={label} className="aspect-square rounded-full bg-zinc-200 dark:bg-zinc-800">
              <DockLabel>{label}</DockLabel>
              <DockIcon>
                <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  {label.slice(0, 2)}
                </span>
              </DockIcon>
            </DockItem>
          ))}
        </Dock>
      </div>
    </div>
  ),
};

export const ToolbarsDynamicAndExpandable: Story = {
  render: () => (
    <div className="space-y-24 p-6">
      <div className="relative h-24">
        <ToolbarDynamic />
      </div>
      <div className="relative h-64">
        <ToolbarExpandable />
      </div>
    </div>
  ),
};
