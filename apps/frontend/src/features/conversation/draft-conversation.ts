const DRAFT_KEY_PREFIX = 'studio:draftConversation:';

function draftKey(appId: string): string {
  return `${DRAFT_KEY_PREFIX}${appId}`;
}

/**
 * 记录每个应用当前预热的空会话 ID（同一应用最多一个）。
 * 点击「新建对话」或进入新会话态时先创建空会话并写入，发送首条消息后清除；
 * 用于保证重复新建时复用同一个空会话，不产生多个没有对话的新会话。
 */
export function readDraftConversationId(appId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(draftKey(appId));
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export function saveDraftConversationId(appId: string, conversationId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(draftKey(appId), conversationId);
  } catch {
    // 存储不可用时仅失去复用能力，不影响会话创建与发送
  }
}

export function clearDraftConversationId(appId: string, conversationId?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (conversationId) {
      const current = window.localStorage.getItem(draftKey(appId));
      if (current && current !== conversationId) return;
    }
    window.localStorage.removeItem(draftKey(appId));
  } catch {
    // ignore
  }
}
