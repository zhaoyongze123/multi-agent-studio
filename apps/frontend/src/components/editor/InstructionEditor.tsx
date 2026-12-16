import { useEffect, useRef } from 'react';
import { EditorView } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
import type { ScopedVariableOption } from '@studio/variable-engine';

interface InstructionEditorProps {
  value: string;
  variables: ScopedVariableOption[];
  readOnly?: boolean;
  onChange?: (value: string) => void;
}

export function InstructionEditor({
  value,
  variables,
  readOnly = false,
  onChange,
}: InstructionEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const variablesRef = useRef(variables);
  variablesRef.current = variables;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!containerRef.current) return;

    const variableCompletionSource = (context: CompletionContext) => {
      const match = context.matchBefore(/\{\{[a-zA-Z0-9_.]*/);
      if (!match) return null;
      return {
        from: match.from,
        options: variablesRef.current.map((v) => ({
          label: `{{${v.token}}}`,
          detail: `${v.type} · ${v.label}`,
          info: v.description,
          apply: `{{${v.token}}}`,
        })),
      };
    };

    const state = EditorState.create({
      doc: value,
      extensions: [
        EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        autocompletion({ override: [variableCompletionSource] }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '&': {
            fontSize: '12px',
            borderRadius: '8px',
            border: '1px solid var(--border)',
            backgroundColor: 'var(--card)',
          },
          '.cm-content': {
            padding: '8px',
            minHeight: '96px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: containerRef.current });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={containerRef} className="w-full" />;
}
