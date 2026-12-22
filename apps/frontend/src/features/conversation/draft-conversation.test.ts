import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDraftConversationId,
  readDraftConversationId,
  saveDraftConversationId,
} from './draft-conversation';

function createFakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

describe('draft-conversation', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createFakeStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores at most one draft conversation per app', () => {
    saveDraftConversationId('app_1', 'conv_a');
    expect(readDraftConversationId('app_1')).toBe('conv_a');

    saveDraftConversationId('app_1', 'conv_b');
    expect(readDraftConversationId('app_1')).toBe('conv_b');
    expect(readDraftConversationId('app_2')).toBeNull();
  });

  it('clears draft only when conversation id matches', () => {
    saveDraftConversationId('app_1', 'conv_a');

    clearDraftConversationId('app_1', 'conv_other');
    expect(readDraftConversationId('app_1')).toBe('conv_a');

    clearDraftConversationId('app_1', 'conv_a');
    expect(readDraftConversationId('app_1')).toBeNull();
  });
});
