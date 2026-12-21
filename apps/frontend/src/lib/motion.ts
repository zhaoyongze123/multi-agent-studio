import type { Transition, Variants } from 'motion/react';

/**
 * Multi-Agent Studio 统一动效设计参数（Motion Tokens）
 *
 * 与 `apps/frontend/src/index.css` 中的 CSS 变量保持 1:1 对齐：
 * - `--motion-fast: 120ms`   -> `MOTION_DURATION.fast (0.12)`
 * - `--motion-normal: 200ms` -> `MOTION_DURATION.normal (0.2)`
 * - `--motion-slow: 280ms`   -> `MOTION_DURATION.slow (0.28)`
 * - `--ease-out-expo`        -> `MOTION_EASE.outExpo`
 *
 * 参考规范：IBM Carbon Productive Motion + Apple HIG + Material Design 3
 */

export const MOTION_DURATION = {
  /** 零时长（用于 reduced-motion 降级或即时状态切换） */
  instant: 0,
  /** 快速反馈：按钮按压、Hover、Tooltip、图标切换（120ms） */
  fast: 0.12,
  /** 常规过渡：消息入场、工作区 Tab 切换、Popover（200ms） */
  normal: 0.2,
  /** 复杂布局：折叠展开、Morphing Dialog、抽屉（280ms） */
  slow: 0.28,
  /** 环境态呼吸周期：仅限运行中节点/流式态提示（1.8s） */
  ambient: 1.8,
} as const;

export const MOTION_EASE = {
  /** 指数减速曲线：对应 CSS `--ease-out-expo`，适合高频工作台入场与面板切换 */
  outExpo: [0.16, 1, 0.3, 1] as const,
  /** 标准缓动曲线：适合布局尺寸与常规状态变化 */
  standard: [0.2, 0, 0, 1] as const,
  /** 退出加速曲线：元素离开视口或关闭浮层时快速收起 */
  exit: [0.4, 0, 1, 1] as const,
} as const;

/**
 * 生产力优先的克制弹簧预设（Productive-first Springs）
 * 严格限制 bounce <= 0.15，避免企业工作台出现过度回弹干扰阅读。
 */
export const MOTION_SPRING = {
  /** 紧凑交互弹簧：Tabs 指示器、Switch、分段选择器 */
  snappy: {
    type: 'spring',
    bounce: 0.08,
    duration: 0.22,
  },
  /** 柔和物理弹簧：共享元素展开、数字滚动 */
  gentle: {
    type: 'spring',
    bounce: 0.12,
    duration: 0.3,
  },
  /** 形态变换弹簧：MorphingDialog / MorphingPopover */
  morph: {
    type: 'spring',
    stiffness: 320,
    damping: 30,
    mass: 0.9,
  },
  /** 指针跟随弹簧：Spotlight / ScrollProgress 等连续映射 */
  pointer: {
    type: 'spring',
    stiffness: 260,
    damping: 24,
    mass: 0.6,
  },
} as const satisfies Record<string, Transition>;

export const MOTION_TRANSITION = {
  instant: { duration: MOTION_DURATION.instant },
  fast: {
    duration: MOTION_DURATION.fast,
    ease: MOTION_EASE.outExpo,
  },
  normal: {
    duration: MOTION_DURATION.normal,
    ease: MOTION_EASE.outExpo,
  },
  slow: {
    duration: MOTION_DURATION.slow,
    ease: MOTION_EASE.outExpo,
  },
  layout: MOTION_SPRING.snappy,
  morph: MOTION_SPRING.morph,
  disclosure: {
    duration: MOTION_DURATION.normal,
    ease: MOTION_EASE.standard,
  },
} as const satisfies Record<string, Transition>;

/** 列表/卡片错峰入场间隔（秒） */
export const MOTION_STAGGER = {
  tight: 0.03,
  normal: 0.05,
  relaxed: 0.08,
} as const;

/**
 * 仅使用合成器加速属性（opacity / transform）的通用 Variants 预设。
 * 禁止对 width / height / top / left 进行逐帧补间动画。
 */
export const MOTION_VARIANTS = {
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: MOTION_TRANSITION.normal },
    exit: { opacity: 0, transition: MOTION_TRANSITION.fast },
  },
  fadeSlideUp: {
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: MOTION_TRANSITION.normal },
    exit: { opacity: 0, y: -4, transition: MOTION_TRANSITION.fast },
  },
  fadeSlideX: {
    initial: { opacity: 0, x: 6 },
    animate: { opacity: 1, x: 0, transition: MOTION_TRANSITION.normal },
    exit: { opacity: 0, x: -6, transition: MOTION_TRANSITION.fast },
  },
  scalePop: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1, transition: MOTION_SPRING.snappy },
    exit: { opacity: 0, scale: 0.96, transition: MOTION_TRANSITION.fast },
  },
} as const satisfies Record<string, Variants>;
