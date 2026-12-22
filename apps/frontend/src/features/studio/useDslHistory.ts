import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkflowDSL } from '@studio/workflow-dsl';

const COALESCE_WINDOW_MS = 350;
const MAX_UNDO_STACK = 20;

/**
 * 流程设计器 DSL 历史栈：管理当前草稿、撤销/重做与快捷键。
 * 同一合并键（如单节点连续输入）在 350ms 内的变更合并为一次撤销记录。
 */
export function useDslHistory() {
  const [dsl, setDsl] = useState<WorkflowDSL | null>(null);
  const [undoStack, setUndoStack] = useState<WorkflowDSL[]>([]);
  const [redoStack, setRedoStack] = useState<WorkflowDSL[]>([]);
  const lastCoalesceRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });

  const commitDsl = useCallback(
    (next: WorkflowDSL, coalesceKey?: string) => {
      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.ts < COALESCE_WINDOW_MS;

      if (dsl && !shouldCoalesce) {
        setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STACK - 1)), dsl]);
        setRedoStack([]);
      }
      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, ts: now } : { key: '', ts: 0 };
      setDsl(next);
    },
    [dsl],
  );

  const handleUndo = useCallback(() => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev || !dsl) return;
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, dsl]);
    setDsl(prev);
  }, [dsl, undoStack]);

  const handleRedo = useCallback(() => {
    const next = redoStack[redoStack.length - 1];
    if (!next || !dsl) return;
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, dsl]);
    setDsl(next);
  }, [dsl, redoStack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      // 输入控件内的撤销/重做交由原生编辑器处理，避免抢占快捷键
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('.cm-editor')))
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  return { dsl, setDsl, commitDsl, undoStack, redoStack, handleUndo, handleRedo };
}
