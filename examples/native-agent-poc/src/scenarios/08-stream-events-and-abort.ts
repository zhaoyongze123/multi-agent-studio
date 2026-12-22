import { pathToFileURL } from 'node:url';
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
  runScenarioEntry,
  withTempDir,
  type ScenarioResult,
  type ToolCallEvidence,
} from '../utils.js';

export async function runStreamEventsAndAbortScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const toolCalls: ToolCallEvidence[] = [];

  try {
    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    await withTempDir('poc-08-stream-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'StreamSandboxAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: 'Write outputs/stream.txt with "STREAM_OK" and briefly confirm.',
        capabilities: [filesystem(), shell()],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({ workspaceBaseDir });

      // Part 1: Structured stream events
      const session1 = await client.create({ manifest });
      let rawModelEvents = 0;
      let runItemEvents = 0;
      let toolCallItems = 0;
      let toolOutputItems = 0;
      try {
        const stream = await runner.run(
          agent,
          'Write STREAM_OK to outputs/stream.txt and reply with done.',
          {
            stream: true,
            maxTurns: 6,
            sandbox: { client, session: session1 },
          },
        );

        for await (const event of stream) {
          if (event.type === 'raw_model_stream_event') {
            rawModelEvents += 1;
          } else if (event.type === 'run_item_stream_event') {
            runItemEvents += 1;
            if (event.item.type === 'tool_call_item') {
              toolCallItems += 1;
              const raw = event.item.rawItem as { name?: unknown; type?: unknown } | undefined;
              toolCalls.push({
                toolName: typeof raw?.name === 'string' ? raw.name : String(raw?.type ?? 'tool'),
                type: event.item.type,
              });
            } else if (event.item.type === 'tool_call_output_item') {
              toolOutputItems += 1;
            }
          }
        }
        await stream.completed;

        if (rawModelEvents === 0 || runItemEvents === 0 || toolCallItems === 0 || toolOutputItems === 0) {
          throw new Error(
            `Incomplete stream events: raw=${rawModelEvents}, runItem=${runItemEvents}, toolCall=${toolCallItems}, toolOutput=${toolOutputItems}`,
          );
        }
        notes.push(
          `Streamed raw=${rawModelEvents}, runItem=${runItemEvents}, toolCall=${toolCallItems}, toolOutput=${toolOutputItems}.`,
        );
      } finally {
        await session1.close();
      }

      // Part 2: AbortSignal cancellation
      const session2 = await client.create({ manifest });
      try {
        const ac = new AbortController();
        ac.abort(new Error('poc-cancelled'));
        let aborted = false;
        try {
          await runner.run(agent, 'Write CANCEL_TEST to outputs/cancel.txt.', {
            maxTurns: 4,
            signal: ac.signal,
            sandbox: { client, session: session2 },
          });
        } catch {
          aborted = true;
        }
        if (!aborted) {
          throw new Error('Expected AbortSignal to cancel runner.run');
        }
        notes.push('AbortSignal cancellation handled cleanly.');
      } finally {
        await session2.close();
      }
    });

    return {
      id: '08-stream-events-and-abort',
      title: 'SDK Structured Stream Events + AbortSignal Cancellation',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts: [],
      notes,
    };
  } catch (error) {
    return {
      id: '08-stream-events-and-abort',
      title: 'SDK Structured Stream Events + AbortSignal Cancellation',
      status: 'failed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts: [],
      notes,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runScenarioEntry(runStreamEventsAndAbortScenario);
}
