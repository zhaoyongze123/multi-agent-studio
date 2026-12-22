import { useEffect, useRef } from 'react';
import { useAui, useAuiState } from '@assistant-ui/react';
import { loadDraftText, saveDraftText } from '@/components/blocks/ai-elements/chat-utils';

export function PlaygroundDraftSync({
  agentId,
  onRegisterRestoreDraft,
}: {
  agentId: string;
  onRegisterRestoreDraft: (fn: (text: string) => void) => void;
}) {
  const aui = useAui();
  const composerText = useAuiState((s) => s.composer.text);
  const draftKey = `playground:${agentId}`;
  const prevKeyRef = useRef<string>(draftKey);
  const hydratedRef = useRef(false);

  useEffect(() => {
    onRegisterRestoreDraft((text: string) => {
      aui.composer().setText(text);
    });
  }, [aui, onRegisterRestoreDraft]);

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const saved = loadDraftText(draftKey);
    if (saved) {
      aui.composer().setText(saved);
    }
  }, [aui, draftKey]);

  useEffect(() => {
    if (prevKeyRef.current !== draftKey) {
      prevKeyRef.current = draftKey;
      aui.composer().setText(loadDraftText(draftKey));
    }
  }, [aui, draftKey]);

  useEffect(() => {
    saveDraftText(draftKey, composerText);
  }, [draftKey, composerText]);

  return null;
}
