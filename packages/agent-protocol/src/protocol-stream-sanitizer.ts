/**
 * Streaming protocol-boundary sanitizer for OpenAI-compatible LLM text streams.
 *
 * Some model providers (notably DeepSeek chat/flash variants) occasionally leak
 * raw tool-calling protocol markup (such as `<||DSML||calls>...`,
 * `<｜DSML｜function_calls>...`, `<|DSML|...>`, `<function_calls>...</function_calls>`,
 * or `<tool_call>...</tool_call>`) directly inside `delta.content` instead of
 * emitting structured `delta.tool_calls`.
 *
 * Architectural contract:
 * 1. Intercept and separate raw protocol markup at the runtime boundary BEFORE
 *    emitting user-visible text deltas or storing assistant/sub-agent content.
 * 2. Preserve raw intercepted protocol fragments in `ProtocolLeakDiagnostics`
 *    for technical diagnostic views (Execution Inspector / Playground Inspector).
 * 3. NEVER execute a tool or fabricate a completed tool call from leaked text.
 */

export interface ProtocolLeakDiagnostics {
  leakedProtocolCount: number;
  leakedProtocolRaw: string[];
  note: string;
}

interface ActiveBlockSpec {
  closePattern: RegExp;
  rawBuffer: string;
}

const PROTOCOL_OPENERS: Array<{
  name: string;
  /** Exact regex anchored at index 0 of remaining candidate buffer */
  startRe: RegExp;
  /** Closing tag regex matching the end of the leaked block */
  closeRe: RegExp;
}> = [
  // DeepSeek DSML block wrappers: <||DSML||calls>, <｜DSML｜function_calls>, < | | DSML | | calls>, etc.
  {
    name: 'dsml_calls',
    startRe: /^<\s*(?:[|\uFF5C]\s*)+DSML\s*(?:[|\uFF5C]\s*)+(?:function_calls|calls)\b[^>]*>/i,
    closeRe: /<\s*\/\s*(?:[|\uFF5C]\s*)+DSML\s*(?:[|\uFF5C]\s*)+(?:function_calls|calls)\s*>/i,
  },
  // Standalone DSML invoke block without outer calls wrapper
  {
    name: 'dsml_invoke',
    startRe: /^<\s*(?:[|\uFF5C]\s*)+DSML\s*(?:[|\uFF5C]\s*)+invoke\b[^>]*>/i,
    closeRe: /<\s*\/\s*(?:[|\uFF5C]\s*)+DSML\s*(?:[|\uFF5C]\s*)+invoke\s*>/i,
  },
  // Any other single/paired DSML tag (<||DSML||parameter ...> or spaced < | | DSML | | parameter ...>)
  {
    name: 'dsml_generic_tag',
    startRe: /^<\s*(?:\/\s*)?(?:[|\uFF5C]\s*)+DSML\s*(?:[|\uFF5C]\s*)+[a-zA-Z0-9_:-]*[^>]*>/i,
    closeRe: /^/, // matched immediately as a single tag if not inside calls/invoke
  },
  // Generic XML function_calls / tool_call leak
  {
    name: 'xml_function_calls',
    startRe: /^<(?:antml:)?function_calls\b[^>]*>/i,
    closeRe: /<\/(?:antml:)?function_calls\s*>/i,
  },
  {
    name: 'xml_tool_call',
    startRe: /^<tool_call\b[^>]*>/i,
    closeRe: /<\/tool_call\s*>/i,
  },
];

/**
 * Returns true if `tail` could be a prefix of a known protocol opening tag
 * (e.g. `<`, `<|`, `<||DSML`, `< | | DSML`, `<｜DS`, `<function_c`, `<tool_`).
 */
function isPotentialOpenerPrefix(tail: string): boolean {
  if (!tail.startsWith('<')) return false;
  if (tail.length > 96) return false;
  // Already contains '>' or a line break so it is either already tested or normal text
  if (tail.includes('>') || tail.includes('\n') || tail.includes('\r')) return false;
  const normalized = tail
    .replace(/[ \t]+/g, '')
    .replace(/[|\uFF5C]+/g, '|')
    .toLowerCase();
  const candidates = [
    '<|dsml|',
    '</|dsml|',
    '<function_calls',
    '<antml:function_calls',
    '<tool_call',
  ];
  for (const prefix of candidates) {
    if (prefix.startsWith(normalized) || normalized.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

export class ProtocolStreamSanitizer {
  private pending = '';
  private activeBlock: ActiveBlockSpec | null = null;
  private readonly leakedSegments: string[] = [];

  /**
   * Feed a raw text delta from the model stream and receive only safe,
   * user-visible text ready to emit downstream.
   */
  push(chunk: string): string {
    if (!chunk) return '';
    let out = '';
    this.pending += chunk;

    while (this.pending.length > 0) {
      if (this.activeBlock) {
        const closeMatch = this.activeBlock.closePattern.exec(this.pending);
        if (closeMatch) {
          const endIdx = closeMatch.index + closeMatch[0].length;
          this.activeBlock.rawBuffer += this.pending.slice(0, endIdx);
          this.recordLeak(this.activeBlock.rawBuffer);
          this.activeBlock = null;
          this.pending = this.pending.slice(endIdx);
          continue;
        }
        // Keep trailing 64 chars in `pending` in case a spaced closing tag is split across chunks
        if (this.pending.length > 64) {
          const keep = 64;
          this.activeBlock.rawBuffer += this.pending.slice(0, this.pending.length - keep);
          this.pending = this.pending.slice(this.pending.length - keep);
        }
        break;
      }

      const ltIdx = this.pending.indexOf('<');
      if (ltIdx === -1) {
        out += this.pending;
        this.pending = '';
        break;
      }

      if (ltIdx > 0) {
        out += this.pending.slice(0, ltIdx);
        this.pending = this.pending.slice(ltIdx);
      }

      // Now `this.pending` starts with '<'
      let matchedOpener = false;
      for (const spec of PROTOCOL_OPENERS) {
        const m = spec.startRe.exec(this.pending);
        if (m) {
          matchedOpener = true;
          const token = m[0];
          this.pending = this.pending.slice(token.length);
          if (spec.name === 'dsml_generic_tag' || token.endsWith('/>')) {
            this.recordLeak(token);
          } else {
            this.activeBlock = {
              closePattern: spec.closeRe,
              rawBuffer: token,
            };
          }
          break;
        }
      }

      if (matchedOpener) {
        continue;
      }

      // If it might be an incomplete protocol opener split across chunks, wait for more data
      if (isPotentialOpenerPrefix(this.pending)) {
        break;
      }

      // Normal '<' (e.g. "x < 2%" or HTML/markdown) — emit '<' and continue scanning
      out += '<';
      this.pending = this.pending.slice(1);
    }

    return out;
  }

  /**
   * Flush any buffered text when the stream finishes.
   * Any unclosed leaked protocol block is recorded in diagnostics rather than
   * leaked into user-visible text.
   */
  flush(): string {
    if (this.activeBlock) {
      this.activeBlock.rawBuffer += this.pending;
      this.recordLeak(this.activeBlock.rawBuffer);
      this.activeBlock = null;
      this.pending = '';
      return '';
    }
    const rest = this.pending;
    this.pending = '';
    // Last-chance check if an unclosed DSML tag fragment arrived right at EOF
    if (/^<\s*(?:\/\s*)?(?:[|\uFF5C]\s*)+DSML/i.test(rest)) {
      this.recordLeak(rest);
      return '';
    }
    return rest;
  }

  hasLeakedProtocol(): boolean {
    return this.leakedSegments.length > 0;
  }

  getDiagnostics(): ProtocolLeakDiagnostics | undefined {
    if (this.leakedSegments.length === 0) return undefined;
    return {
      leakedProtocolCount: this.leakedSegments.length,
      leakedProtocolRaw: [...this.leakedSegments],
      note: '检测到模型在普通文本流中输出原始工具调用协议片段，已在运行时边界拦截并隔离至技术诊断信息，未据此伪造或触发工具执行。',
    };
  }

  private recordLeak(raw: string): void {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (this.leakedSegments.length < 10) {
      this.leakedSegments.push(trimmed.slice(0, 4000));
    }
  }
}

/**
 * Convenience helper for non-streaming text sanitization at runtime boundaries.
 */
export function sanitizeProtocolText(text: string): {
  visibleText: string;
  diagnostics?: ProtocolLeakDiagnostics;
} {
  const sanitizer = new ProtocolStreamSanitizer();
  const visible = (sanitizer.push(text) + sanitizer.flush()).trim();
  return {
    visibleText: visible,
    diagnostics: sanitizer.getDiagnostics(),
  };
}
