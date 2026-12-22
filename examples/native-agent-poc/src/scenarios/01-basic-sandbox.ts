import { pathToFileURL } from 'node:url';
import {
  Capabilities,
  Manifest,
  SandboxAgent,
  dir,
  file,
  filesystem,
  shell,
} from '@openai/agents-core/sandbox';
import { UnixLocalSandboxClient } from '@openai/agents-core/sandbox/local';
import { createDeepSeekModel, createModelSettings, createRunner } from '../model.js';
import {
  decodeUtf8,
  extractToolCalls,
  runScenarioEntry,
  sha256,
  withTempDir,
  type ScenarioResult,
} from '../utils.js';

interface OrdersSummary {
  orderCount: number;
  totalAmount: number;
}

export async function runBasicSandboxScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  let toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const csvContent = [
      'order_id,customer,amount',
      'ORD-001,Alice,120.50',
      'ORD-002,Bob,85.00',
      'ORD-003,Carol,240.25',
      'ORD-004,Dave,54.25',
    ].join('\n');
    const expectedCount = 4;
    const expectedTotal = 500;

    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    await withTempDir('poc-01-basic-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          'inputs/orders.csv': file({ content: csvContent }),
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'BasicSandboxAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: [
          'You are a data analyst running inside a sandbox workspace.',
          'Read inputs/orders.csv, compute orderCount (integer) and totalAmount (number),',
          'and write valid JSON to outputs/summary.json with keys orderCount and totalAmount.',
          'Verify the written file exists before replying.',
        ].join(' '),
        capabilities: [filesystem(), shell()],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({ workspaceBaseDir });
      const session = await client.create({ manifest });
      try {
        const result = await runner.run(
          agent,
          'Read inputs/orders.csv and write outputs/summary.json with orderCount and totalAmount.',
          {
            maxTurns: 8,
            sandbox: { client, session },
          },
        );
        toolCalls = extractToolCalls(result.newItems);
        if (toolCalls.length === 0) {
          throw new Error('Expected at least one sandbox tool call, got 0');
        }

        const rawBytes = await session.readFile({ path: 'outputs/summary.json' });
        const content = decodeUtf8(rawBytes);
        const parsed = JSON.parse(content) as OrdersSummary;
        if (parsed.orderCount !== expectedCount || Math.abs(parsed.totalAmount - expectedTotal) > 1e-6) {
          throw new Error(
            `Unexpected summary.json content: ${JSON.stringify(parsed)} (expected count=${expectedCount}, total=${expectedTotal})`,
          );
        }

        artifacts.push({
          path: 'outputs/summary.json',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: sha256(rawBytes),
        });
        notes.push(`Explicit [filesystem(), shell()] succeeded with ${toolCalls.length} tool calls.`);
      } finally {
        await session.close();
      }

      // Probe Capabilities.default() (includes compaction()) compatibility with DeepSeek Chat Completions
      const defaultAgent = new SandboxAgent({
        name: 'DefaultCapProbeAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: 'Reply with OK after checking the workspace.',
        capabilities: Capabilities.default(),
      });
      const probeSession = await client.create();
      try {
        await runner.run(defaultAgent, 'List files in current directory and reply OK.', {
          maxTurns: 4,
          sandbox: { client, session: probeSession },
        });
        notes.push('Capabilities.default() probe: SUCCEEDED on deepseek-flash.');
      } catch (probeErr) {
        const msg = probeErr instanceof Error ? probeErr.message : String(probeErr);
        notes.push(`Capabilities.default() probe: FAILED (${msg}). Explicit capabilities recommended.`);
      } finally {
        await probeSession.close();
      }
    });

    return {
      id: '01-basic-sandbox',
      title: 'Basic SandboxAgent + Manifest + Filesystem/Shell',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '01-basic-sandbox',
      title: 'Basic SandboxAgent + Manifest + Filesystem/Shell',
      status: 'failed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runScenarioEntry(runBasicSandboxScenario);
}
