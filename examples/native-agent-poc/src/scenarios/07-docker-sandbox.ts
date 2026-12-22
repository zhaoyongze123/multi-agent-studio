import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  Manifest,
  SandboxAgent,
  dir,
  filesystem,
  shell,
} from '@openai/agents-core/sandbox';
import { DockerSandboxClient } from '@openai/agents-core/sandbox/local';
import { createDeepSeekModel, createModelSettings, createRunner } from '../model.js';
import {
  decodeUtf8,
  extractToolCalls,
  runScenarioEntry,
  sha256,
  withTempDir,
  type ScenarioResult,
} from '../utils.js';

const execFileAsync = promisify(execFile);

async function isDockerAvailable(): Promise<boolean> {
  try {
    await execFileAsync('docker', ['info', '--format', '{{.ServerVersion}}'], {
      timeout: 5000,
    });
    return true;
  } catch {
    return false;
  }
}

export async function runDockerSandboxScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  let toolCalls: ScenarioResult['toolCalls'] = [];

  const dockerReady = await isDockerAvailable();
  if (!dockerReady) {
    return {
      id: '07-docker-sandbox',
      title: 'DockerSandboxClient Isolation & Binary Readback',
      status: 'skipped',
      durationMs: Date.now() - startedAt,
      toolCalls: [],
      artifacts: [],
      notes: ['Docker daemon not running on host; skipped without fabricating pass.'],
    };
  }

  try {
    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    await withTempDir('poc-07-docker-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'DockerIsolationAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: 'Create outputs/docker_ok.txt containing DOCKER_SANDBOX_VERIFIED using your tools.',
        capabilities: [filesystem(), shell()],
        defaultManifest: manifest,
      });

      const client = new DockerSandboxClient({
        workspaceBaseDir,
        networkMode: 'none',
      });
      const session = await client.create({ manifest });
      try {
        const result = await runner.run(
          agent,
          'Write DOCKER_SANDBOX_VERIFIED to outputs/docker_ok.txt.',
          {
            maxTurns: 6,
            sandbox: { client, session },
          },
        );
        toolCalls = extractToolCalls(result.newItems);
        const rawBytes = await session.readFile({ path: 'outputs/docker_ok.txt' });
        const content = decodeUtf8(rawBytes);
        if (!content.includes('DOCKER_SANDBOX_VERIFIED')) {
          throw new Error(`Unexpected file content in Docker sandbox: ${content}`);
        }
        artifacts.push({
          path: 'outputs/docker_ok.txt',
          sizeBytes: rawBytes.byteLength,
          sha256: sha256(rawBytes),
        });
        notes.push('DockerSandboxClient (networkMode=none) verified with Uint8Array readback.');
      } finally {
        await session.close();
      }
    });

    return {
      id: '07-docker-sandbox',
      title: 'DockerSandboxClient Isolation & Binary Readback',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '07-docker-sandbox',
      title: 'DockerSandboxClient Isolation & Binary Readback',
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
  void runScenarioEntry(runDockerSandboxScenario);
}
