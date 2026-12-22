import { pathToFileURL } from 'node:url';
import path from 'node:path';
import {
  Manifest,
  SandboxAgent,
  dir,
  file,
  filesystem,
  shell,
  skills,
} from '@openai/agents-core/sandbox';
import { UnixLocalSandboxClient, localDirLazySkillSource } from '@openai/agents-core/sandbox/local';
import { createDeepSeekModel, createModelSettings, createRunner } from '../model.js';
import {
  decodeUtf8,
  extractToolCalls,
  runScenarioEntry,
  sha256,
  withTempDir,
  type ScenarioResult,
} from '../utils.js';

interface SalesAuditOutput {
  row_count: number;
  gross_total: number;
  tax_13pct: number;
  net_total: number;
  audit_rule_version: string;
}

const SKILLS_DIR = path.resolve(import.meta.dirname, '../fixtures/skills');

export async function runCapabilitiesAndSkillsScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  let toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const csvContent = [
      'sku,qty,unit_price',
      'SKU-A,10,25.50',
      'SKU-B,4,100.00',
      'SKU-C,3,15.00',
    ].join('\n');
    // Independent expectation: 10*25.5 + 4*100 + 3*15 = 255 + 400 + 45 = 700.00
    // tax_13pct = 91.00, net_total = 609.00
    const expectedGross = 700;
    const expectedTax = 91;
    const expectedNet = 609;

    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    await withTempDir('poc-02-skills-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          'inputs/sales.csv': file({ content: csvContent }),
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'SalesAuditSkillAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: [
          'You are a financial audit agent inside a sandbox workspace.',
          'Use the available sales-audit skill: read its references/rules.md, run its scripts/calc_tax.py on inputs/sales.csv,',
          'and write the complete JSON result (including audit_rule_version) to outputs/audit.json.',
        ].join(' '),
        capabilities: [
          filesystem(),
          shell(),
          skills({
            lazyFrom: localDirLazySkillSource({ src: SKILLS_DIR }),
          }),
        ],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({ workspaceBaseDir });
      const session = await client.create({ manifest });
      try {
        const result = await runner.run(
          agent,
          'Audit inputs/sales.csv using the sales-audit skill and write outputs/audit.json.',
          {
            maxTurns: 10,
            sandbox: { client, session },
          },
        );
        toolCalls = extractToolCalls(result.newItems);
        const rawBytes = await session.readFile({ path: 'outputs/audit.json' });
        const content = decodeUtf8(rawBytes);
        const parsed = JSON.parse(content) as SalesAuditOutput;

        if (
          parsed.row_count !== 3 ||
          Math.abs(parsed.gross_total - expectedGross) > 1e-6 ||
          Math.abs(parsed.tax_13pct - expectedTax) > 1e-6 ||
          Math.abs(parsed.net_total - expectedNet) > 1e-6 ||
          parsed.audit_rule_version !== '2026-Q4'
        ) {
          throw new Error(`Audit JSON mismatch: ${JSON.stringify(parsed)}`);
        }

        const usedSkillLoader = toolCalls.some((c) => c.toolName === 'load_skill');
        const usedShell = toolCalls.some((c) => c.toolName === 'exec_command');
        if (!usedSkillLoader || !usedShell) {
          throw new Error(
            `Expected load_skill and exec_command tool calls for skill script, got: ${JSON.stringify(toolCalls)}`,
          );
        }

        artifacts.push({
          path: 'outputs/audit.json',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: sha256(rawBytes),
        });
        notes.push(`Lazy skill loaded and executed calc_tax.py + rules.md (audit_rule_version=2026-Q4).`);
      } finally {
        await session.close();
      }
    });

    return {
      id: '02-capabilities-and-skills',
      title: 'SDK Lazy Skills + Shell Script + References',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '02-capabilities-and-skills',
      title: 'SDK Lazy Skills + Shell Script + References',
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
  void runScenarioEntry(runCapabilitiesAndSkillsScenario);
}
