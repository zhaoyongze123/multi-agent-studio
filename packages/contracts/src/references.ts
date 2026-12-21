import { z } from 'zod';

/**
 * 用户消息操作意图。
 * 仅表达用户的操作目的，不是授权凭证；是否允许写操作必须由后端权限与执行策略决定。
 */
export const MessageIntentSchema = z.enum([
  'ask',
  'explain',
  'summarize',
  'translate',
  'rewrite',
  'regenerate',
  'resummarize',
  'execute',
]);
export type MessageIntent = z.infer<typeof MessageIntentSchema>;

export type MessageIntentPolicy = 'standard' | 'read_only' | 'execute';

/** 只读分析意图：只允许读取类工具，不得启动工作流或产生任何业务写入。 */
export const READ_ONLY_MESSAGE_INTENTS: readonly MessageIntent[] = [
  'explain',
  'summarize',
  'translate',
  'rewrite',
  'regenerate',
  'resummarize',
];

export function isReadOnlyMessageIntent(intent?: MessageIntent | null): boolean {
  return Boolean(intent && READ_ONLY_MESSAGE_INTENTS.includes(intent));
}

export function resolveMessageIntentPolicy(intent?: MessageIntent | null): MessageIntentPolicy {
  if (!intent || intent === 'ask') return 'standard';
  if (intent === 'execute') return 'execute';
  return 'read_only';
}

export const ContextReferenceKindSchema = z.enum(['message', 'artifact', 'run', 'attachment']);
export type ContextReferenceKind = z.infer<typeof ContextReferenceKindSchema>;

export const MAX_CONTEXT_REFERENCES = 8;
export const MAX_REFERENCE_EXCERPT_CHARS = 4000;
export const MAX_REFERENCES_TOTAL_CHARS = 12000;

/**
 * 引用定位信息：按引用资源类型使用对应字段，未使用字段保持缺省。
 * - 文本类：startOffset/endOffset 或 heading/lineStart/lineEnd
 * - Excel：sheet + range（如 A3:C3）
 * - PDF：page
 * - JSON：jsonPath
 * - 执行记录：nodeId/invocationId/attempt
 */
export const ContextReferenceLocatorSchema = z
  .object({
    startOffset: z.number().int().nonnegative().optional(),
    endOffset: z.number().int().nonnegative().optional(),
    sheet: z.string().min(1).max(120).optional(),
    range: z.string().min(1).max(64).optional(),
    page: z.number().int().positive().optional(),
    jsonPath: z.string().min(1).max(400).optional(),
    lineStart: z.number().int().positive().optional(),
    lineEnd: z.number().int().positive().optional(),
    heading: z.string().max(200).optional(),
    nodeId: z.string().min(1).max(120).optional(),
    invocationId: z.string().min(1).max(120).optional(),
    attempt: z.number().int().positive().optional(),
  })
  .strict();
export type ContextReferenceLocator = z.infer<typeof ContextReferenceLocatorSchema>;

export const ContextReferenceSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  kind: ContextReferenceKindSchema,
  sourceId: z.string().min(1).max(160),
  label: z.string().max(240).optional(),
  excerpt: z.string().max(MAX_REFERENCE_EXCERPT_CHARS).optional(),
  runId: z.string().min(1).max(160).optional(),
  version: z.number().int().positive().optional(),
  locator: ContextReferenceLocatorSchema.optional(),
});
export type ContextReference = z.infer<typeof ContextReferenceSchema>;

export const MAX_SUGGESTED_FOLLOWUPS = 3;
export const MAX_FOLLOWUP_LABEL_CHARS = 60;
export const MAX_FOLLOWUP_PROMPT_CHARS = 400;

/**
 * 推荐追问：回答的附加结构化内容，不混入 Markdown 正文。
 * 与管理员配置的 Application.suggestedPrompts（开场提示）语义独立。
 */
export const SuggestedFollowupSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(MAX_FOLLOWUP_LABEL_CHARS),
  prompt: z.string().trim().min(1).max(MAX_FOLLOWUP_PROMPT_CHARS),
  intent: MessageIntentSchema,
  references: z.array(ContextReferenceSchema).max(MAX_CONTEXT_REFERENCES).optional(),
});
export type SuggestedFollowup = z.infer<typeof SuggestedFollowupSchema>;

/** 结构化校验推荐追问：逐条校验、拒绝空值、按标签/问题去重并限制最多三条。 */
export function sanitizeSuggestedFollowups(raw: unknown): SuggestedFollowup[] {
  if (!Array.isArray(raw)) return [];
  const result: SuggestedFollowup[] = [];
  const normalize = (value: string) => value.replace(/\s+/g, '').toLowerCase();
  for (const item of raw) {
    const parsed = SuggestedFollowupSchema.safeParse(item);
    if (!parsed.success) continue;
    const labelKey = normalize(parsed.data.label);
    const promptKey = normalize(parsed.data.prompt);
    if (!labelKey || !promptKey) continue;
    const duplicated = result.some(
      (existing) =>
        normalize(existing.label) === labelKey || normalize(existing.prompt) === promptKey,
    );
    if (duplicated) continue;
    result.push(parsed.data);
    if (result.length >= MAX_SUGGESTED_FOLLOWUPS) break;
  }
  return result;
}

/** 对引用集合应用单条与总上下文预算限制，防止大文本引用挤占模型上下文。 */
export function fitContextReferencesToBudget(
  references: ContextReference[],
  options?: { maxCount?: number; maxExcerptChars?: number; maxTotalChars?: number },
): ContextReference[] {
  const maxCount = options?.maxCount ?? MAX_CONTEXT_REFERENCES;
  const maxExcerptChars = options?.maxExcerptChars ?? MAX_REFERENCE_EXCERPT_CHARS;
  let remaining = options?.maxTotalChars ?? MAX_REFERENCES_TOTAL_CHARS;
  const result: ContextReference[] = [];
  for (const ref of references.slice(0, maxCount)) {
    if (ref.excerpt === undefined) {
      result.push(ref);
      continue;
    }
    const allowed = Math.max(0, Math.min(maxExcerptChars, remaining));
    const excerpt = ref.excerpt.slice(0, allowed);
    remaining -= excerpt.length;
    const { excerpt: _dropped, ...rest } = ref;
    result.push(excerpt.length > 0 ? { ...rest, excerpt } : rest);
  }
  return result;
}
