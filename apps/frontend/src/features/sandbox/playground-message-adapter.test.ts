import { describe, expect, it } from 'vitest';
import type { PlaygroundMessageDto } from './api';
import {
  convertPlaygroundMessageToThreadMessage,
  toPlaygroundMessageParts,
} from './playground-message-adapter';

const baseMessage: PlaygroundMessageDto = {
  id: 'msg_1',
  role: 'assistant',
  content: '最终回答',
  status: 'completed',
  loadedSkills: [],
  toolTraces: [
    {
      callId: 'call_1',
      toolName: 'search_docs',
      args: { query: 'mcp' },
      status: 'completed',
      result: { hits: 2 },
    },
  ],
  createdAt: '2026-12-23T00:00:00.000Z',
};

describe('playground message adapter', () => {
  it('projects tool traces, error and text in stable diagnostic order', () => {
    const parts = toPlaygroundMessageParts({
      ...baseMessage,
      error: '上游失败',
    });
    expect(parts.map((p) => p.kind)).toEqual(['tool_call', 'error', 'text']);
  });

  it('converts assistant message into structured assistant-ui parts instead of plain text', () => {
    const converted = convertPlaygroundMessageToThreadMessage({
      ...baseMessage,
      error: '上游失败',
    });
    expect(converted.role).toBe('assistant');
    const content = converted.content as Array<{ type: string; name?: string; text?: string }>;
    expect(content.map((p) => p.type)).toEqual(['tool-call', 'data', 'text']);
    expect(content[1]?.name).toBe('error');
    expect(content[2]?.text).toBe('最终回答');
    expect(converted.status).toEqual({ type: 'complete', reason: 'stop' });
  });

  it('maps streaming/failed/cancelled statuses and user messages', () => {
    expect(
      convertPlaygroundMessageToThreadMessage({ ...baseMessage, status: 'streaming' }).status,
    ).toEqual({ type: 'running' });
    expect(
      convertPlaygroundMessageToThreadMessage({ ...baseMessage, status: 'failed' }).status,
    ).toEqual({ type: 'incomplete', reason: 'error' });
    const user = convertPlaygroundMessageToThreadMessage({
      ...baseMessage,
      id: 'msg_u',
      role: 'user',
      content: '你好',
      toolTraces: [],
    });
    expect(user.role).toBe('user');
    expect(user.content).toEqual([{ type: 'text', text: '你好' }]);
  });

  it('keeps an empty text placeholder when no structured parts exist', () => {
    const converted = convertPlaygroundMessageToThreadMessage({
      ...baseMessage,
      content: '',
      toolTraces: [],
    });
    expect(converted.content).toEqual([{ type: 'text', text: ' ' }]);
  });
});
