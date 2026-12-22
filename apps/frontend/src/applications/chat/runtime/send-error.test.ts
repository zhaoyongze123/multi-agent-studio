import { describe, expect, it } from 'vitest';
import { toFriendlySendError } from './send-error';

describe('toFriendlySendError', () => {
  it('keeps backend business message as is', () => {
    expect(toFriendlySendError(new Error('消息处理失败，请稍后重试'))).toBe('消息处理失败，请稍后重试');
  });

  it('maps raw technical errors to friendly fallback', () => {
    expect(toFriendlySendError(new Error('Internal server error'))).toBe('发送消息失败，请稍后重试');
    expect(toFriendlySendError(new Error('Failed to fetch'))).toBe('发送消息失败，请稍后重试');
  });

  it('maps 413 / payload too large errors to attachment hint', () => {
    expect(toFriendlySendError(new Error('request entity too large'))).toBe('附件过大，请压缩后重试');
    expect(toFriendlySendError(new Error('Sandbox service /main-agent/step returned HTTP 413'))).toBe(
      '附件过大，请压缩后重试',
    );
  });

  it('falls back for non-Error values', () => {
    expect(toFriendlySendError('boom')).toBe('发送消息失败，请稍后重试');
    expect(toFriendlySendError(undefined)).toBe('发送消息失败，请稍后重试');
  });
});
