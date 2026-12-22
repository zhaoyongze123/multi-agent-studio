export type AppendTextPart = {
  readonly type: string;
  readonly text?: string;
};

/**
 * 从 Composer 追加消息的 content 中提取纯文本。
 * 正式 Chat 与 Playground 共用同一投影规则：仅取 text 分片、以换行拼接并去除首尾空白。
 */
export function extractAppendText(content: readonly AppendTextPart[]): string {
  return content
    .filter(
      (part): part is { readonly type: 'text'; readonly text: string } =>
        part.type === 'text' && typeof part.text === 'string',
    )
    .map((part) => part.text)
    .join('\n')
    .trim();
}
