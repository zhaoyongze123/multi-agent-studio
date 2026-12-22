import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { RunItem } from '@openai/agents-core';

export type ScenarioStatus = 'passed' | 'failed' | 'skipped';

export interface ToolCallEvidence {
  toolName: string;
  type: string;
}

export interface ScenarioResult {
  id: string;
  title: string;
  status: ScenarioStatus;
  durationMs: number;
  toolCalls: ToolCallEvidence[];
  artifacts: Array<{ path: string; sizeBytes: number; sha256: string }>;
  notes: string[];
  error?: string;
}

export function sha256(data: Uint8Array | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function extractToolCalls(items: readonly RunItem[]): ToolCallEvidence[] {
  const calls: ToolCallEvidence[] = [];
  for (const item of items) {
    if (item.type === 'tool_call_item') {
      const raw = item.rawItem as { name?: unknown; type?: unknown } | undefined;
      const toolName =
        typeof raw?.name === 'string'
          ? raw.name
          : typeof raw?.type === 'string'
            ? raw.type
            : 'unknown_tool';
      calls.push({ toolName, type: item.type });
    }
  }
  return calls;
}

export async function withTempDir<T>(
  prefix: string,
  fn: (dir: string) => Promise<T>,
): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function decodeUtf8(data: string | Uint8Array): string {
  return typeof data === 'string' ? data : Buffer.from(data).toString('utf8');
}

export function extractJsonObject<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate) as T;
}

export async function runScenarioEntry(
  fn: () => Promise<ScenarioResult>,
): Promise<void> {
  const result = await fn();
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'failed') {
    process.exitCode = 1;
  }
}
