import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  Manifest,
  SandboxAgent,
  dir,
  file,
  filesystem,
  shell,
  skills,
} from '@openai/agents-core/sandbox';
import { DockerSandboxClient, localDirLazySkillSource } from '@openai/agents-core/sandbox/local';
import { ArtifactAccessDeniedError, LocalArtifactStore } from '../artifact-store.js';
import { createDeepSeekModel, createModelSettings, createRunner } from '../model.js';
import {
  decodeUtf8,
  extractToolCalls,
  runScenarioEntry,
  sha256,
  withTempDir,
  type ScenarioResult,
  type ToolCallEvidence,
} from '../utils.js';

const execFileAsync = promisify(execFile);
const SKILLS_DIR = path.resolve(import.meta.dirname, '../fixtures/skills');
const XLSX_TOOL_SCRIPT = path.join(SKILLS_DIR, 'excel-artifact-tools/scripts/xlsx_tool.py');

interface AnalysisJson {
  rowCount: number;
  totalRevenue: number;
  topRegion: string;
}

async function isDockerAvailable(): Promise<boolean> {
  try {
    await execFileAsync('docker', ['info', '--format', '{{.ServerVersion}}'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

async function isContainerAlive(containerId: string): Promise<boolean> {
  try {
    await execFileAsync('docker', ['inspect', containerId], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

function hasZipMagic(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

async function buildSampleSalesXlsx(tmpDir: string): Promise<Uint8Array> {
  const rowsJsonPath = path.join(tmpDir, 'raw_rows.json');
  const xlsxPath = path.join(tmpDir, 'sales_raw.xlsx');
  const rows = [
    { orderId: 'S-01', region: 'East', revenue: 1200 },
    { orderId: 'S-02', region: 'West', revenue: 850 },
    { orderId: 'S-03', region: 'North', revenue: 1950 },
    { orderId: 'S-04', region: 'South', revenue: 1000 },
  ];
  await fs.writeFile(rowsJsonPath, JSON.stringify(rows), 'utf8');
  await execFileAsync('python3', [XLSX_TOOL_SCRIPT, 'write', rowsJsonPath, xlsxPath]);
  const buf = await fs.readFile(xlsxPath);
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  if (!hasZipMagic(bytes)) {
    throw new Error('Generated sales_raw.xlsx does not have valid ZIP/XLSX magic bytes');
  }
  return bytes;
}

export async function runMultiAgentArtifactsScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  const toolCalls: ToolCallEvidence[] = [];

  if (!(await isDockerAvailable())) {
    return {
      id: '09-multi-agent-artifacts',
      title: 'POC-C: Multi-Agent Docker Binary Artifact Handoff & ACL',
      status: 'skipped',
      durationMs: Date.now() - startedAt,
      toolCalls: [],
      artifacts: [],
      notes: ['Docker daemon not running on host; skipped.'],
    };
  }

  try {
    const { model, baseUrl } = createDeepSeekModel();
    const modelSettings = createModelSettings({ baseUrl });
    const runner = createRunner();

    await withTempDir('poc-09-artifacts-', async (baseDir) => {
      const storeDir = path.join(baseDir, 'artifact-store');
      const dirA = path.join(baseDir, 'sandbox-a');
      const dirB = path.join(baseDir, 'sandbox-b');
      const fixtureDir = path.join(baseDir, 'fixtures');
      await Promise.all([
        fs.mkdir(storeDir, { recursive: true }),
        fs.mkdir(dirA, { recursive: true }),
        fs.mkdir(dirB, { recursive: true }),
        fs.mkdir(fixtureDir, { recursive: true }),
      ]);

      const store = new LocalArtifactStore(storeDir);
      await store.init();

      const rawXlsxBytes = await buildSampleSalesXlsx(fixtureDir);
      const runId = `run_${Date.now()}`;
      const agentAId = 'agent-a-analyzer';
      const agentBId = 'agent-b-reporter';
      const agentCId = 'agent-c-unauthorized';

      // --- Stage 1: Agent A in isolated Docker Sandbox A ---
      const manifestA = new Manifest({
        entries: {
          'inputs/sales_raw.xlsx': file({ content: rawXlsxBytes }),
          outputs: dir(),
        },
      });

      const agentA = new SandboxAgent({
        name: agentAId,
        model,
        modelSettings,
        instructions: [
          'You are a data analysis agent in an isolated Docker sandbox.',
          'Use the excel-artifact-tools skill (scripts/xlsx_tool.py) to read inputs/sales_raw.xlsx.',
          'Compute rowCount (integer), totalRevenue (number), and topRegion (string).',
          'Create THREE real files in outputs/:',
          '1) outputs/analysis.json with keys rowCount, totalRevenue, topRegion.',
          '2) outputs/cleaned_sales.csv with header orderId,region,revenue and all rows.',
          '3) outputs/analysis.xlsx using scripts/xlsx_tool.py write from a JSON array of summary rows.',
          'Verify all 3 files exist in outputs/ before finishing.',
        ].join(' '),
        capabilities: [
          filesystem(),
          shell(),
          skills({ lazyFrom: localDirLazySkillSource({ src: SKILLS_DIR }) }),
        ],
        defaultManifest: manifestA,
      });

      const clientA = new DockerSandboxClient({ workspaceBaseDir: dirA, networkMode: 'none' });
      const sessionA = await clientA.create({ manifest: manifestA });
      const containerIdA = sessionA.state.containerId;
      const workspaceRootA = sessionA.state.workspaceRootPath;

      let upstreamIds: string[];
      let upstreamHashes: Record<string, string>;

      try {
        const resA = await runner.run(
          agentA,
          'Analyze inputs/sales_raw.xlsx and write outputs/analysis.json, outputs/cleaned_sales.csv, and outputs/analysis.xlsx.',
          {
            maxTurns: 12,
            sandbox: { client: clientA, session: sessionA },
          },
        );
        toolCalls.push(...extractToolCalls(resA.newItems));

        const [jsonBytesRaw, csvBytesRaw, xlsxBytesRaw] = await Promise.all([
          sessionA.readFile({ path: 'outputs/analysis.json' }),
          sessionA.readFile({ path: 'outputs/cleaned_sales.csv' }),
          sessionA.readFile({ path: 'outputs/analysis.xlsx' }),
        ]);

        const analysisParsed = JSON.parse(decodeUtf8(jsonBytesRaw)) as AnalysisJson;
        if (
          analysisParsed.rowCount !== 4 ||
          Math.abs(analysisParsed.totalRevenue - 5000) > 1e-6 ||
          analysisParsed.topRegion !== 'North'
        ) {
          throw new Error(`Agent A analysis.json mismatch: ${JSON.stringify(analysisParsed)}`);
        }
        if (!hasZipMagic(xlsxBytesRaw)) {
          throw new Error('Agent A outputs/analysis.xlsx is not a valid binary XLSX (missing PK magic)');
        }
        const csvText = decodeUtf8(csvBytesRaw);
        if (!csvText.includes('North') || !csvText.includes('1950')) {
          throw new Error(`Agent A cleaned_sales.csv missing expected data: ${csvText}`);
        }

        const regJson = await store.register({
          name: 'analysis.json',
          mimeType: 'application/json',
          bytes: jsonBytesRaw,
          sourceAgentId: agentAId,
          runId,
          allowedAgentIds: [agentBId],
        });
        const regCsv = await store.register({
          name: 'cleaned_sales.csv',
          mimeType: 'text/csv',
          bytes: csvBytesRaw,
          sourceAgentId: agentAId,
          runId,
          allowedAgentIds: [agentBId],
        });
        const regXlsx = await store.register({
          name: 'analysis.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          bytes: xlsxBytesRaw,
          sourceAgentId: agentAId,
          runId,
          allowedAgentIds: [agentBId],
        });

        upstreamIds = [regJson.id, regCsv.id, regXlsx.id];
        upstreamHashes = {
          'analysis.json': regJson.sha256,
          'cleaned_sales.csv': regCsv.sha256,
          'analysis.xlsx': regXlsx.sha256,
        };

        for (const rec of [regJson, regCsv, regXlsx]) {
          artifacts.push({ path: `A:${rec.name}`, sizeBytes: rec.sizeBytes, sha256: rec.sha256 });
        }
        notes.push(`Agent A (container=${containerIdA.slice(0, 12)}) produced 3 verified artifacts.`);
      } finally {
        await sessionA.close();
      }

      // --- Stage 2: Verify Sandbox A destroyed & artifacts persist ---
      if (await isContainerAlive(containerIdA)) {
        throw new Error(`Expected container A (${containerIdA}) to be destroyed after close()`);
      }
      for (const id of upstreamIds) {
        await store.readAuthorized(id, agentBId);
      }
      notes.push(`Verified container A (${containerIdA.slice(0, 12)}) destroyed while 3 artifacts remained intact.`);

      // --- Stage 3: Unauthorized Agent C negative test ---
      let deniedRead = false;
      try {
        await store.readAuthorized(upstreamIds[0]!, agentCId);
      } catch (err) {
        if (err instanceof ArtifactAccessDeniedError) {
          deniedRead = true;
        } else {
          throw err;
        }
      }
      let deniedManifest = false;
      try {
        await store.buildAuthorizedManifestEntries(upstreamIds, agentCId);
      } catch (err) {
        if (err instanceof ArtifactAccessDeniedError) {
          deniedManifest = true;
        } else {
          throw err;
        }
      }
      if (!deniedRead || !deniedManifest) {
        throw new Error('Expected ArtifactAccessDeniedError for unauthorized Agent C');
      }
      notes.push(`Unauthorized agent "${agentCId}" blocked by ArtifactStore ACL.`);

      // --- Stage 4: Inject authorized originals into Docker Sandbox B ---
      const { entries: authorizedInputs } = await store.buildAuthorizedManifestEntries(
        upstreamIds,
        agentBId,
        'inputs',
      );
      const manifestB = new Manifest({
        entries: {
          ...authorizedInputs,
          outputs: dir(),
        },
      });

      const agentB = new SandboxAgent({
        name: agentBId,
        model,
        modelSettings,
        instructions: [
          'You are a report generation agent in an isolated Docker sandbox.',
          'Read the authorized input files under inputs/ (use excel-artifact-tools scripts/xlsx_tool.py to inspect inputs/analysis.xlsx, and read inputs/cleaned_sales.csv).',
          'Create TWO real files in outputs/:',
          '1) outputs/report.md summarizing total revenue and top region.',
          '2) outputs/report.pdf generated from outputs/report.md using excel-artifact-tools scripts/make_pdf.py.',
          'Verify both files exist before replying.',
        ].join(' '),
        capabilities: [
          filesystem(),
          shell(),
          skills({ lazyFrom: localDirLazySkillSource({ src: SKILLS_DIR }) }),
        ],
        defaultManifest: manifestB,
      });

      const clientB = new DockerSandboxClient({ workspaceBaseDir: dirB, networkMode: 'none' });
      const sessionB = await clientB.create({ manifest: manifestB });
      try {
        const containerIdB = sessionB.state.containerId;
        const workspaceRootB = sessionB.state.workspaceRootPath;
        if (containerIdB === containerIdA || workspaceRootB === workspaceRootA) {
          throw new Error('Expected Sandbox B to have distinct containerId and workspaceRootPath');
        }

        // Byte-for-byte SHA-256 verification inside Sandbox B before Agent B runs
        for (const [name, expectedHash] of Object.entries(upstreamHashes)) {
          const injectedBytes = await sessionB.readFile({ path: `inputs/${name}` });
          const actualHash = sha256(injectedBytes);
          if (actualHash !== expectedHash) {
            throw new Error(
              `Hash mismatch for injected inputs/${name}: expected ${expectedHash}, got ${actualHash}`,
            );
          }
        }
        notes.push(`Verified byte-for-byte SHA-256 match for all 3 artifacts inside container B (${containerIdB.slice(0, 12)}).`);

        // Notice prompt gives ONLY filenames—no upstream numbers or text summary
        const resB = await runner.run(
          agentB,
          'Process inputs/analysis.xlsx, inputs/cleaned_sales.csv, and inputs/analysis.json to produce outputs/report.md and outputs/report.pdf.',
          {
            maxTurns: 12,
            sandbox: { client: clientB, session: sessionB },
          },
        );
        toolCalls.push(...extractToolCalls(resB.newItems));

        const [reportMdBytes, reportPdfBytes] = await Promise.all([
          sessionB.readFile({ path: 'outputs/report.md' }),
          sessionB.readFile({ path: 'outputs/report.pdf' }),
        ]);

        const reportMd = decodeUtf8(reportMdBytes);
        const normalizedMd = reportMd.replaceAll(',', '');
        if (!normalizedMd.includes('5000') || !reportMd.includes('North')) {
          throw new Error(`Agent B outputs/report.md missing expected findings (5000, North): ${reportMd}`);
        }

        const pdfHeader = Buffer.from(reportPdfBytes.subarray(0, 8)).toString('ascii');
        const pdfTail = Buffer.from(reportPdfBytes.subarray(Math.max(0, reportPdfBytes.byteLength - 16))).toString('ascii');
        if (!pdfHeader.startsWith('%PDF-1.4') || !pdfTail.includes('%%EOF')) {
          throw new Error(`Agent B outputs/report.pdf is not a valid PDF binary (header=${pdfHeader})`);
        }

        const regMd = await store.register({
          name: 'report.md',
          mimeType: 'text/markdown',
          bytes: reportMdBytes,
          sourceAgentId: agentBId,
          runId,
          allowedAgentIds: [],
          parentArtifactIds: upstreamIds,
        });
        const regPdf = await store.register({
          name: 'report.pdf',
          mimeType: 'application/pdf',
          bytes: reportPdfBytes,
          sourceAgentId: agentBId,
          runId,
          allowedAgentIds: [],
          parentArtifactIds: upstreamIds,
        });

        artifacts.push(
          { path: `B:${regMd.name}`, sizeBytes: regMd.sizeBytes, sha256: regMd.sha256 },
          { path: `B:${regPdf.name}`, sizeBytes: regPdf.sizeBytes, sha256: regPdf.sha256 },
        );
        notes.push('Agent B generated derived report.md and binary report.pdf with parentArtifactIds lineage.');
      } finally {
        await sessionB.close();
      }
    });

    return {
      id: '09-multi-agent-artifacts',
      title: 'POC-C: Multi-Agent Docker Binary Artifact Handoff & ACL',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '09-multi-agent-artifacts',
      title: 'POC-C: Multi-Agent Docker Binary Artifact Handoff & ACL',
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
  void runScenarioEntry(runMultiAgentArtifactsScenario);
}
