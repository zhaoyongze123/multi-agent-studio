import fs from 'node:fs/promises';
import path from 'node:path';
import { getDeepSeekConfig } from './model.js';
import { runBasicSandboxScenario } from './scenarios/01-basic-sandbox.js';
import { runCapabilitiesAndSkillsScenario } from './scenarios/02-capabilities-and-skills.js';
import { runSandboxWithFunctionToolsScenario } from './scenarios/03-sandbox-with-function-tools.js';
import { runAgentsAsToolsScenario } from './scenarios/04-agents-as-tools.js';
import { runResumeAndSnapshotScenario } from './scenarios/05-resume-and-snapshot.js';
import { runMultiTurnSessionScenario } from './scenarios/06-multi-turn-session.js';
import { runDockerSandboxScenario } from './scenarios/07-docker-sandbox.js';
import { runStreamEventsAndAbortScenario } from './scenarios/08-stream-events-and-abort.js';
import { runMultiAgentArtifactsScenario } from './scenarios/09-multi-agent-artifacts.js';
import type { ScenarioResult } from './utils.js';

const REPORT_PATH = path.resolve(import.meta.dirname, '../poc-report.json');

async function main(): Promise<void> {
  const { baseUrl, modelName } = getDeepSeekConfig();
  console.log(`Running @studio/native-agent-poc against ${baseUrl} (model=${modelName})...\n`);

  const runners: Array<() => Promise<ScenarioResult>> = [
    runBasicSandboxScenario,
    runCapabilitiesAndSkillsScenario,
    runSandboxWithFunctionToolsScenario,
    runAgentsAsToolsScenario,
    runResumeAndSnapshotScenario,
    runMultiTurnSessionScenario,
    runDockerSandboxScenario,
    runStreamEventsAndAbortScenario,
    runMultiAgentArtifactsScenario,
  ];

  const results: ScenarioResult[] = [];
  for (const runScenario of runners) {
    const res = await runScenario();
    results.push(res);
    const badge = res.status === 'passed' ? 'PASS' : res.status === 'skipped' ? 'SKIP' : 'FAIL';
    console.log(`[${badge}] ${res.id} (${res.durationMs}ms) - ${res.title}`);
    if (res.notes.length > 0) {
      for (const note of res.notes) {
        console.log(`       note: ${note}`);
      }
    }
    if (res.error) {
      console.error(`       error: ${res.error}`);
    }
  }

  await fs.writeFile(
    REPORT_PATH,
    JSON.stringify(
      {
        executedAt: new Date().toISOString(),
        baseUrl,
        modelName,
        sdkVersion: '0.23.2',
        results,
      },
      null,
      2,
    ),
    'utf8',
  );

  const passed = results.filter((r) => r.status === 'passed').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  const failed = results.filter((r) => r.status === 'failed').length;
  console.log(`\nSummary: ${passed} passed, ${skipped} skipped, ${failed} failed.`);
  console.log(`Report written to: ${REPORT_PATH}`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

void main();
