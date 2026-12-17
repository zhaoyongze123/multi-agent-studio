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
  private readonly flushIntervalMs: number;
  private readonly maxChars: number;
  private readonly onFlush: (chunk: string) => Promise<void>;

  constructor(options: DeltaBatcherOptions) {
    this.flushIntervalMs = options.flushIntervalMs ?? 100;
    this.maxChars = options.maxChars ?? 256;
    this.onFlush = options.onFlush;
  }

  push(delta: string): void {
    if (!delta) return;
    this.buffer += delta;
    if (this.buffer.length >= this.maxChars) {
      void this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, this.flushIntervalMs);
    }
  }

  async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.buffer) {
      await this.flushChain;
      return;
    }
    const payload = this.buffer;
    this.buffer = '';
    this.flushChain = this.flushChain.then(() => this.onFlush(payload));
    await this.flushChain;
  }
}
