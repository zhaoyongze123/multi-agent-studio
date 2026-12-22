import { pathToFileURL } from 'node:url';
import { MemorySession } from '@openai/agents-core';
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

export async function runMultiTurnSessionScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  const toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const token = 'AUDIT-TOKEN-9472';
    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();
    const memorySession = new MemorySession();

    await withTempDir('poc-06-session-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'SessionMemoryAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: [
          'You are a sandbox assistant.',
          'Remember identifiers mentioned in earlier turns of the conversation and follow file instructions.',
        ].join(' '),
        capabilities: [filesystem(), shell()],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({ workspaceBaseDir });
      const sandboxSession = await client.create({ manifest });

      try {
        const turn1 = await runner.run(
          agent,
          `Remember our business token is ${token}. Create outputs/note.txt with the single line "initialized".`,
          {
            maxTurns: 6,
            session: memorySession,
            sandbox: { client, session: sandboxSession },
          },
        );
        toolCalls.push(...extractToolCalls(turn1.newItems));

        const turn2 = await runner.run(
          agent,
          'Append the business token mentioned in the previous turn to outputs/note.txt.',
          {
            maxTurns: 6,
            session: memorySession,
            sandbox: { client, session: sandboxSession },
          },
        );
        toolCalls.push(...extractToolCalls(turn2.newItems));

        const rawBytes = await sandboxSession.readFile({ path: 'outputs/note.txt' });
        const content = decodeUtf8(rawBytes);
        if (!content.includes(token)) {
          throw new Error(`Expected ${token} in outputs/note.txt, got: ${JSON.stringify(content)}`);
        }

        const historyItems = await memorySession.getItems();
        if (historyItems.length < 4) {
          throw new Error(`Expected structured multi-turn history in MemorySession, got ${historyItems.length} items`);
        }

        artifacts.push({
          path: 'outputs/note.txt',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: sha256(rawBytes),
        });
        notes.push(`MemorySession persisted ${historyItems.length} structured items across 2 turns.`);
      } finally {
        await sandboxSession.close();
      }
    });

    return {
      id: '06-multi-turn-session',
      title: 'SDK MemorySession Multi-Turn Context Recovery',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '06-multi-turn-session',
      title: 'SDK MemorySession Multi-Turn Context Recovery',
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
  void runScenarioEntry(runMultiTurnSessionScenario);
}
