// 后端未映射或网络层抛出的技术性错误前缀，避免英文原文直接展示给用户
const TECHNICAL_ERROR_PATTERN =
  /^(Internal server error|request entity too large|Payload Too Large|Failed to fetch|NetworkError|HTTP 5\d\d)/i;

/**
 * 把发送消息失败的错误映射为可展示给用户的中文提示。
 * 后端已返回的业务中文文案保持原样，技术性错误统一兜底。
 */
export function toFriendlySendError(err: unknown): string {
  if (err instanceof Error) {
    const message = err.message.trim();
    if (/413|entity too large/i.test(message)) return '附件过大，请压缩后重试';
    if (message && !TECHNICAL_ERROR_PATTERN.test(message)) return message;
  }
  return '发送消息失败，请稍后重试';
}
