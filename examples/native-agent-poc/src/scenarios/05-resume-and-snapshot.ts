import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  Manifest,
  SandboxAgent,
  dir,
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

export async function runResumeAndSnapshotScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  const toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    await withTempDir('poc-05-resume-', async (baseDir) => {
      const workspaceBaseDir = path.join(baseDir, 'workspaces');
      const snapshotDir = path.join(baseDir, 'snapshots');
      await fs.mkdir(workspaceBaseDir, { recursive: true });
      await fs.mkdir(snapshotDir, { recursive: true });

      const manifest = new Manifest({
        entries: {
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'CheckpointAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: [
          'You manage checkpoint files inside a sandbox workspace.',
          'Follow the user instructions exactly using your filesystem or shell tools.',
        ].join(' '),
        capabilities: [filesystem(), shell()],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({
        workspaceBaseDir,
        snapshot: { type: 'local', baseDir: snapshotDir },
      });

      let serializedState: Record<string, unknown>;
      const session1 = await client.create({ manifest });
      try {
        const res1 = await runner.run(
          agent,
          'Create outputs/checkpoint.txt containing the exact line PHASE_1_OK.',
          {
            maxTurns: 6,
            sandbox: { client, session: session1 },
          },
        );
        toolCalls.push(...extractToolCalls(res1.newItems));
        serializedState = await client.serializeSessionState(session1.state);
        notes.push(`Turn 1 serialized state keys: ${Object.keys(serializedState).join(', ')}`);
      } finally {
        await session1.close();
      }

      const restoredState = await client.deserializeSessionState(serializedState);
      const session2 = await client.resume(restoredState);
      try {
        const res2 = await runner.run(
          agent,
          'Read outputs/checkpoint.txt and append a new line PHASE_2_OK to it without removing PHASE_1_OK.',
          {
            maxTurns: 6,
            sandbox: { client, session: session2 },
          },
        );
        toolCalls.push(...extractToolCalls(res2.newItems));

        const rawBytes = await session2.readFile({ path: 'outputs/checkpoint.txt' });
        const content = decodeUtf8(rawBytes);
        if (!content.includes('PHASE_1_OK') || !content.includes('PHASE_2_OK')) {
          throw new Error(`Expected both PHASE_1_OK and PHASE_2_OK, got: ${JSON.stringify(content)}`);
        }

        artifacts.push({
          path: 'outputs/checkpoint.txt',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: sha256(rawBytes),
        });
        notes.push('Snapshot + serializeSessionState + deserializeSessionState + resume verified.');
      } finally {
        await session2.close();
      }
    });

    return {
      id: '05-resume-and-snapshot',
      title: 'Sandbox Snapshot + State Serialization + Resume',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '05-resume-and-snapshot',
      title: 'Sandbox Snapshot + State Serialization + Resume',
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
  void runScenarioEntry(runResumeAndSnapshotScenario);
}
