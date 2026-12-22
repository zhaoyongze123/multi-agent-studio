import { useEffect, useState } from 'react';

export type ViewportMode = 'mobile' | 'tablet' | 'desktop';

/**
 * 标准响应式断点（与 Tailwind md=768px / lg=1024px 及 6 视口验收矩阵严格对齐）
 */
export const VIEWPORT_BREAKPOINTS = {
  mobileMax: 767,
  tabletMax: 1023,
} as const;

export function classifyViewportWidth(width: number): ViewportMode {
  if (!Number.isFinite(width) || width <= VIEWPORT_BREAKPOINTS.mobileMax) {
    return 'mobile';
  }
  if (width <= VIEWPORT_BREAKPOINTS.tabletMax) {
    return 'tablet';
  }
  return 'desktop';
}

export function computeKeyboardInsetPx(
  innerHeight: number,
  visualHeight: number,
  visualOffsetTop = 0,
): number {
  if (
    !Number.isFinite(innerHeight) ||
    !Number.isFinite(visualHeight) ||
    !Number.isFinite(visualOffsetTop)
  ) {
    return 0;
  }
  const raw = Math.round(innerHeight - visualHeight - visualOffsetTop);
  // 忽略浏览器地址栏微小抖动（< 80px），仅在软键盘真正弹出时补偿底部偏移
  return raw >= 80 ? raw : 0;
}

function readCurrentWidth(): number {
  return typeof window === 'undefined' ? 1440 : window.innerWidth;
}

export function useViewportMode(): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(() => classifyViewportWidth(readCurrentWidth()));

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      const next = classifyViewportWidth(window.innerWidth);
      setMode((prev) => (prev === next ? prev : next));
    };
    onResize();
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return mode;
}

/**
 * 监听移动端 VisualViewport 变化，返回软键盘遮挡高度（px），用于键盘自适应 Composer。
 */
export function useVisualViewportKeyboardOffset(): number {
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const next = computeKeyboardInsetPx(window.innerHeight, vv.height, vv.offsetTop);
      setKeyboardOffset((prev) => (prev === next ? prev : next));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return keyboardOffset;
}
