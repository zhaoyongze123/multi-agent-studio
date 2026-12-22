import { pathToFileURL } from 'node:url';
import { tool } from '@openai/agents-core';
import {
  Manifest,
  SandboxAgent,
  dir,
  file,
  filesystem,
  shell,
} from '@openai/agents-core/sandbox';
import { UnixLocalSandboxClient } from '@openai/agents-core/sandbox/local';
import { z } from 'zod';
import { createDeepSeekModel, createModelSettings, createRunner } from '../model.js';
import {
  decodeUtf8,
  extractToolCalls,
  runScenarioEntry,
  sha256,
  withTempDir,
  type ScenarioResult,
} from '../utils.js';

interface CnyInvoice {
  invoiceId: string;
  usdAmount: number;
  rate: number;
  cnyAmount: number;
}

export async function runSandboxWithFunctionToolsScenario(): Promise<ScenarioResult> {
  const startedAt = Date.now();
  const notes: string[] = [];
  const artifacts: ScenarioResult['artifacts'] = [];
  let toolCalls: ScenarioResult['toolCalls'] = [];

  try {
    const invoiceJson = JSON.stringify({
      invoiceId: 'INV-2026-88',
      currency: 'USD',
      amount: 200,
    });
    const fixedRate = 7.25;
    const expectedCny = 1450;

    const { model, baseUrl } = createDeepSeekModel();
    const runner = createRunner();

    const lookupExchangeRate = tool({
      name: 'lookup_exchange_rate',
      description: 'Look up the official CNY exchange rate for a foreign currency.',
      parameters: z.object({
        currency: z.enum(['USD', 'EUR']),
      }),
      execute: async ({ currency }) => {
        const rates: Record<'USD' | 'EUR', number> = { USD: fixedRate, EUR: 7.85 };
        return JSON.stringify({ currency, target: 'CNY', rate: rates[currency] });
      },
    });

    await withTempDir('poc-03-tools-', async (workspaceBaseDir) => {
      const manifest = new Manifest({
        entries: {
          'inputs/usd_invoice.json': file({ content: invoiceJson }),
          outputs: dir(),
        },
      });

      const agent = new SandboxAgent({
        name: 'InvoiceFxAgent',
        model,
        modelSettings: createModelSettings({ baseUrl }),
        instructions: [
          'You are an invoice settlement agent.',
          'Read inputs/usd_invoice.json, call lookup_exchange_rate to get the USD->CNY rate,',
          'compute cnyAmount = amount * rate, and write JSON to outputs/cny_invoice.json',
          'with keys: invoiceId, usdAmount, rate, cnyAmount.',
        ].join(' '),
        capabilities: [filesystem(), shell()],
        tools: [lookupExchangeRate],
        defaultManifest: manifest,
      });

      const client = new UnixLocalSandboxClient({ workspaceBaseDir });
      const session = await client.create({ manifest });
      try {
        const result = await runner.run(
          agent,
          'Convert inputs/usd_invoice.json to CNY using lookup_exchange_rate and write outputs/cny_invoice.json.',
          {
            maxTurns: 8,
            sandbox: { client, session },
          },
        );
        toolCalls = extractToolCalls(result.newItems);
        const calledFx = toolCalls.some((c) => c.toolName === 'lookup_exchange_rate');
        if (!calledFx) {
          throw new Error(`Expected lookup_exchange_rate tool call, got: ${JSON.stringify(toolCalls)}`);
        }

        const rawBytes = await session.readFile({ path: 'outputs/cny_invoice.json' });
        const content = decodeUtf8(rawBytes);
        const parsed = JSON.parse(content) as CnyInvoice;
        if (
          parsed.invoiceId !== 'INV-2026-88' ||
          parsed.usdAmount !== 200 ||
          Math.abs(parsed.rate - fixedRate) > 1e-6 ||
          Math.abs(parsed.cnyAmount - expectedCny) > 1e-6
        ) {
          throw new Error(`Unexpected cny_invoice.json: ${JSON.stringify(parsed)}`);
        }

        artifacts.push({
          path: 'outputs/cny_invoice.json',
          sizeBytes: Buffer.byteLength(content, 'utf8'),
          sha256: sha256(rawBytes),
        });
        notes.push('Business Function Tool (lookup_exchange_rate) coexisted cleanly with Sandbox capabilities.');
      } finally {
        await session.close();
      }
    });

    return {
      id: '03-sandbox-with-function-tools',
      title: 'SandboxAgent + Business Function Tool Coexistence',
      status: 'passed',
      durationMs: Date.now() - startedAt,
      toolCalls,
      artifacts,
      notes,
    };
  } catch (error) {
    return {
      id: '03-sandbox-with-function-tools',
      title: 'SandboxAgent + Business Function Tool Coexistence',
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
  void runScenarioEntry(runSandboxWithFunctionToolsScenario);
}
