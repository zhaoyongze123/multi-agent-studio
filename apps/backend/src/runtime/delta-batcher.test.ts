import { describe, expect, it } from 'vitest';
import { DeltaBatcher } from './delta-batcher.js';

describe('DeltaBatcher', () => {
  it('coalesces 100 rapid token chunks into <= 10 writes while preserving exact concatenated text', async () => {
    const writes: string[] = [];
    const batcher = new DeltaBatcher({
      flushIntervalMs: 100,
      maxChars: 256,
      onFlush: async (chunk) => {
        writes.push(chunk);
      },
    });

    const expectedParts: string[] = [];
    for (let i = 0; i < 100; i++) {
      const token = `tok${i}_`;
      expectedParts.push(token);
      batcher.push(token);
    }
    await batcher.flush();

    expect(writes.length).toBeLessThanOrEqual(10);
    expect(writes.length).toBeGreaterThanOrEqual(1);
    expect(writes.join('')).toBe(expectedParts.join(''));
  });

  it('flushes buffered deltas on timer when below maxChars', async () => {
    const writes: string[] = [];
    const batcher = new DeltaBatcher({
      flushIntervalMs: 25,
      maxChars: 256,
      onFlush: async (chunk) => {
        writes.push(chunk);
      },
    });

    batcher.push('hello ');
    batcher.push('world');
    expect(writes).toHaveLength(0);

    await new Promise((r) => setTimeout(r, 60));
    await batcher.flush();
    expect(writes).toEqual(['hello world']);
  });

  it('propagates onFlush persistence failure from flush()', async () => {
    const batcher = new DeltaBatcher({
      flushIntervalMs: 100,
      maxChars: 5,
      onFlush: async () => {
        throw new Error('db write failed');
      },
    });

    batcher.push('123456');
    await expect(batcher.flush()).rejects.toThrow('db write failed');
  });
});
