import { pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Agent } from '@openai/agents-core';
import {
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
  extractToolCalls,
  runScenarioEntry,
  withTempDir,
  type ScenarioResult,
} from '../utils.js';

export async function runAgentsAsToolsScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  let toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const rawCsv = ['region,revenue', 'East,320', 'West,180', 'North,500'].join('\n');
    // Expected total = 1000, top region = North (500)

    const { model, baseUrl } = createDeepSeekModel();
    const modelSettings = createModelSettings({ baseUrl });
    const runner = createRunner();

    await withTempDir('poc-04-agents-as-tools-', async (baseDir) => {
      const analyzerManifest = new Manifest({
        entries: {
          'inputs/raw.csv': file({ content: rawCsv }),
          outputs: dir(),
        },
      });
      const writerManifest = new Manifest({
        entries: {
          outputs: dir(),
        },
      });

      const analyzerBaseDir = path.join(baseDir, 'analyzer');
      const writerBaseDir = path.join(baseDir, 'writer');
      await fs.mkdir(analyzerBaseDir, { recursive: true });
      await fs.mkdir(writerBaseDir, { recursive: true });

      const analyzerClient = new UnixLocalSandboxClient({
        workspaceBaseDir: analyzerBaseDir,
      });
      const writerClient = new UnixLocalSandboxClient({
        workspaceBaseDir: writerBaseDir,
      });

      const analyzerSession = await analyzerClient.create({ manifest: analyzerManifest });
      const writerSession = await writerClient.create({ manifest: writerManifest });

      try {
        if (analyzerSession.state.workspaceRootPath === writerSession.state.workspaceRootPath) {
          throw new Error('Expected isolated workspaceRootPath for each sub-agent');
        }

        const analyzerAgent = new SandboxAgent({
          name: 'DataAnalyzerAgent',
          model,
          modelSettings,
          instructions: [
            'You analyze inputs/raw.csv in your sandbox workspace.',
            'Compute totalRevenue and topRegion, write outputs/stats.json, and return the JSON string.',
          ].join(' '),
          capabilities: [filesystem(), shell()],
          defaultManifest: analyzerManifest,
        });

        const writerAgent = new SandboxAgent({
          name: 'ReportWriterAgent',
          model,
          modelSettings,
          instructions: [
            'You format provided statistics into a concise executive report.',
            'Write the report to outputs/report.md in your workspace and return the report text.',
          ].join(' '),
          capabilities: [filesystem(), shell()],
          defaultManifest: writerManifest,
        });

        const coordinator = new Agent({
          name: 'CoordinatorAgent',
          model,
          modelSettings,
          instructions: [
            'You coordinate two specialist sandbox agents.',
            'First call run_data_analyzer to analyze inputs/raw.csv.',
            'Then pass its result to run_report_writer to produce the final report.',
            'Return the final report including the exact total revenue (1000) and top region (North).',
          ].join(' '),
          tools: [
            analyzerAgent.asTool({
              toolName: 'run_data_analyzer',
              toolDescription: 'Analyze inputs/raw.csv in an isolated data sandbox and return stats JSON.',
              runConfig: {
                sandbox: { client: analyzerClient, session: analyzerSession },
              },
              runOptions: { maxTurns: 6 },
            }),
            writerAgent.asTool({
              toolName: 'run_report_writer',
              toolDescription: 'Write a formatted markdown report in an isolated writer sandbox from stats.',
              runConfig: {
                sandbox: { client: writerClient, session: writerSession },
              },
              runOptions: { maxTurns: 6 },
            }),
          ],
        });

        const result = await runner.run(
          coordinator,
          'Coordinate the analyzer and writer agents to produce the regional revenue report.',
          { maxTurns: 8 },
        );

        toolCalls = extractToolCalls(result.newItems);
        const calledAnalyzer = toolCalls.some((c) => c.toolName === 'run_data_analyzer');
        const calledWriter = toolCalls.some((c) => c.toolName === 'run_report_writer');
        if (!calledAnalyzer || !calledWriter) {
          throw new Error(
            `Expected both sub-agent tools to be called, got: ${JSON.stringify(toolCalls)}`,
          );
        }

        const output = String(result.finalOutput ?? '');
        const normalizedOutput = output.replaceAll(',', '');
        if (!normalizedOutput.includes('1000') || !output.includes('North')) {
          throw new Error(`Coordinator output missing expected stats (1000, North): ${output}`);
        }

        notes.push(
          `Analyzer workspace (${analyzerSession.state.workspaceRootPath}) and Writer workspace (${writerSession.state.workspaceRootPath}) stayed isolated.`,
        );
      } finally {
        await Promise.allSettled([analyzerSession.close(), writerSession.close()]);
      }
    });

    return {
      id: '04-agents-as-tools',
      title: 'Coordinator Agent + Isolated Sandbox Sub-Agents (asTool)',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts: [],
      notes,
    };
  } catch (error) {
    return {
      id: '04-agents-as-tools',
      title: 'Coordinator Agent + Isolated Sandbox Sub-Agents (asTool)',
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
  void runScenarioEntry(runAgentsAsToolsScenario);
}
