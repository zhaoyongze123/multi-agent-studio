export interface DeltaBatcherOptions {
  flushIntervalMs?: number;
  maxChars?: number;
  onFlush: (chunk: string) => Promise<void>;
}

/**
 * Coalesces high-frequency streaming text deltas before persisting them to
 * PostgreSQL (EventStore + RunSnapshot), preserving exact order and guaranteeing
 * full flush before any non-delta lifecycle event.
 */
export class DeltaBatcher {
  private buffer = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushChain: Promise<void> = Promise.resolve();
  private lastError: unknown = null;
  private readonly flushIntervalMs: number;
  private readonly maxChars: number;
  private readonly onFlush: (chunk: string) => Promise<void>;

  constructor(options: DeltaBatcherOptions) {
    this.flushIntervalMs = options.flushIntervalMs ?? 100;
    this.maxChars = options.maxChars ?? 256;
    this.onFlush = options.onFlush;
  }

  private enqueueFlush(payload: string): void {
    const next = this.flushChain.then(async () => {
      try {
        await this.onFlush(payload);
      } catch (err) {
        if (!this.lastError) {
          this.lastError = err;
        }
        throw err;
      }
    });
    // Prevent unhandledRejection when triggered from timer/maxChars while still preserving error in flushChain / lastError
    next.catch(() => undefined);
    this.flushChain = next;
  }

  push(delta: string): void {
    if (!delta) return;
    this.buffer += delta;
    if (this.buffer.length >= this.maxChars) {
      const payload = this.buffer;
      this.buffer = '';
      this.enqueueFlush(payload);
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.buffer) {
          const payload = this.buffer;
          this.buffer = '';
          this.enqueueFlush(payload);
        }
      }, this.flushIntervalMs);
    }
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.buffer) {
      const payload = this.buffer;
      this.buffer = '';
      this.enqueueFlush(payload);
    }
    try {
      await this.flushChain;
      if (this.lastError) {
        throw this.lastError;
      }
    } finally {
      this.lastError = null;
    }
  }
}
