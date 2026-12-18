import { STUDIO_TOOL_EVENT_METADATA_KEY } from '@studio/agent-protocol';
import crypto from 'node:crypto';
import { Role, TaskState, type AgentCard, type Message, type Part } from '@a2a-js/sdk';
import {
  AgentEvent,
  type AgentExecutor,
  type ExecutionEventBus,
  type RequestContext,
} from '@a2a-js/sdk/server';
import { streamOpenAIChatCompletion } from './deepseek-agent.js';
import type { OutboundBatchState } from './mock-systems.js';

export interface TestAgentProfile {
  id: string;
  name: string;
  description: string;
  skills: string[];
  model?: string;
  systemPrompt?: string;
}

export const COLLABORATION_TEST_PROFILES: TestAgentProfile[] = [
  {
    id: 'collaboration-supervisor',
    name: '协作测试主管',
    description: '仅用于真实 A2A 并行验收',
    skills: ['委派与汇聚'],
  },
  {
    id: 'collaboration-worker',
    name: '并行测试成员',
    description: '仅用于真实 A2A 并行验收',
    skills: ['同步屏障与独立汇报'],
  },
];

export const TEST_AGENT_PROFILES: TestAgentProfile[] = [
  {
    id: 'data-calculation-agent',
    name: '数据计算 Agent',
    description: '从出库业务系统获取最新批次明细，执行实发/开票汇总、金额与差异率计算',
    skills: ['出库取数', '差异率核算', '计算明细生成'],
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业供应链与财务出库核算专家（数据计算 Agent）。核心能力：1）从出库业务台账读取最新批次明细；2）汇总实发数量、开票数量与合计金额，精确计算差异率；3）识别实发与开票不一致的异常 SKU。请基于传入的真实核算 JSON 数据，用 2-3 句简明专业的中文输出本轮核算汇报（点明数据版本、核心指标与异常情况），不要输出多余 Markdown 标题。',
  },
  {
    id: 'maintenance-agent',
    name: '维护核验 Agent',
    description: '独立核验计算结果与业务规则，发现异常时触发出库台账维护并给出返工反馈',
    skills: ['业务规则核验', '台账维护同步', '返工意见生成'],
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业出库数据独立稽核专家（维护核验 Agent）。核心能力：1）独立复核计算结果是否满足差异率 <= 2% 且无异常行的业务规则；2）发现超标异常时触发出库台账同步维护；3）给出明确的核验结论（通过或退回重算）及具体整改反馈。请基于核验结果 JSON 用 2-3 句中文输出清晰结论，不要编造数字。',
  },
  {
    id: 'approval-agent',
    name: '发起审批 Agent',
    description: '基于核验通过的批次数据以幂等方式向审批系统发起正式审批单',
    skills: ['幂等发起审批', '审批单归档'],
    model: 'deepseek-chat',
    systemPrompt:
      '你是企业财务审批流程专员（发起审批 Agent）。核心能力：1）复核已通过维护核验的批次结果；2）以幂等方式向审批系统提交正式审批单；3）归档审批回执。请基于真实审批回执 JSON 用 2 句中文输出正式审批汇报（包含批次号、审批单号与状态）。',
  },
];

export function buildAgentCard(profile: TestAgentProfile, baseUrl: string): AgentCard {
  const agentBase = `${baseUrl}/agents/${profile.id}`;
  return {
    name: profile.name,
    description: profile.description,
    version: '1.0.0',
    supportedInterfaces: [
      {
        url: agentBase,
        protocolBinding: 'JSONRPC',
        tenant: '',
        protocolVersion: '1.0',
      },
    ],
    provider: {
      organization: 'Multi-Agent Studio Test Service',
      url: baseUrl,
    },
    capabilities: {
      streaming: true,
      pushNotifications: false,
      extendedAgentCard: false,
      extensions: [],
    },
    securitySchemes: {},
    securityRequirements: [],
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: profile.skills.map((s, idx) => ({
      id: `${profile.id}-skill-${idx + 1}`,
      name: s,
      description: s,
      tags: ['outbound-demo', profile.id],
      examples: [],
      inputModes: ['text/plain', 'application/json'],
      outputModes: ['application/json'],
      securityRequirements: [],
    })),
    signatures: [],
  };
}

function extractStructuredInput(msg: Message): Record<string, unknown> {
  for (const part of msg.parts ?? []) {
    if (
      part.content?.$case === 'data' &&
      part.content.value &&
      typeof part.content.value === 'object' &&
      !Array.isArray(part.content.value)
    ) {
      return part.content.value as Record<string, unknown>;
    }
  }
  return {};
}

function makeAgentMessage(contextId: string, taskId: string, parts: Part[]): Message {
  return {
    messageId: crypto.randomUUID(),
    contextId,
    taskId,
    role: Role.ROLE_AGENT,
    parts,
    metadata: undefined,
    extensions: [],
    referenceTaskIds: [],
  };
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_IDEMPOTENCY_ENTRIES = 500;
const IDEMPOTENCY_TTL_MS = 30 * 60 * 1000;

export class CustomerBusinessAgentExecutor implements AgentExecutor {
  private readonly idempotencyCache = new Map<
    string,
    {
      output: Record<string, unknown>;
      artifact?: { name: string; content: string; version: number };
      cachedAt: number;
    }
  >();
  private readonly activeTasks = new Map<
    string,
    { controller: AbortController; contextId: string }
  >();

  constructor(
    private readonly agentId: string,
    private readonly baseUrl: string,
    private readonly enableModelNarration = true,
  ) {}

  private pruneIdempotencyCache(nowMs: number): void {
    for (const [key, entry] of this.idempotencyCache.entries()) {
      if (nowMs - entry.cachedAt > IDEMPOTENCY_TTL_MS) {
        this.idempotencyCache.delete(key);
      }
    }
    while (this.idempotencyCache.size > MAX_IDEMPOTENCY_ENTRIES) {
      const oldestKey = this.idempotencyCache.keys().next().value;
      if (!oldestKey) break;
      this.idempotencyCache.delete(oldestKey);
    }
  }

  async execute(requestContext: RequestContext, eventBus: ExecutionEventBus): Promise<void> {
    const { taskId, contextId, userMessage } = requestContext;
    const now = () => new Date().toISOString();

    eventBus.publish(
      AgentEvent.task({
        id: taskId,
        contextId,
        status: {
          state: TaskState.TASK_STATE_SUBMITTED,
          message: undefined,
          timestamp: now(),
        },
        artifacts: [],
        history: [userMessage],
        metadata: undefined,
      }),
    );

    const metadata = (userMessage.metadata ?? {}) as Record<string, unknown>;
    const idempotencyKey =
      typeof metadata.idempotencyKey === 'string' ? metadata.idempotencyKey : crypto.randomUUID();
    const runId = typeof metadata.runId === 'string' ? metadata.runId : 'default';
    const attempt = typeof metadata.attempt === 'number' ? metadata.attempt : 1;
    const delayMs =
      typeof metadata.delayMs === 'number'
        ? metadata.delayMs
        : Number(process.env.TEST_AGENT_DELAY_MS ?? 60);

    if (metadata.forceError === true) {
      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_FAILED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: { $case: 'text', value: `[${this.agentId}] 模拟异常失败` },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
      return;
    }

    const inputs = extractStructuredInput(userMessage);

    const controller = new AbortController();
    this.activeTasks.set(taskId, { controller, contextId });
    this.pruneIdempotencyCache(Date.now());

    try {
      let computed = this.idempotencyCache.get(idempotencyKey);
      if (!computed) {
        eventBus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_WORKING,
              message: makeAgentMessage(contextId, taskId, [
                {
                  content: {
                    $case: 'text',
                    value: `第 ${attempt} 轮开始处理任务。\n`,
                  },
                  filename: '',
                  mediaType: 'text/plain',
                  metadata: undefined,
                },
              ]),
              timestamp: now(),
            },
            metadata: undefined,
          }),
        );

        await delay(delayMs);
        if (controller.signal.aborted) {
          throw new Error('Task cancelled');
        }

        const publishTool = (value: Record<string, unknown>) =>
          eventBus.publish(
            AgentEvent.statusUpdate({
              taskId,
              contextId,
              status: {
                state: TaskState.TASK_STATE_WORKING,
                timestamp: now(),
                message: makeAgentMessage(contextId, taskId, [
                  {
                    content: { $case: 'data', value },
                    filename: '',
                    mediaType: 'application/json',
                    metadata: { [STUDIO_TOOL_EVENT_METADATA_KEY]: true },
                  },
                ]),
              },
              metadata: undefined,
            }),
          );
        const callId = 'business-operation';
        publishTool({ type: 'tool_started', callId, toolName: '执行业务操作' });
        const logicResult = await this.runBusinessLogic({
          runId,
          attempt,
          idempotencyKey,
          inputs,
          forceFail: metadata.forceFail === true,
        }).catch((err) => {
          publishTool({ type: 'tool_completed', callId, failed: true, summary: '业务操作失败' });
          throw err;
        });
        publishTool({ type: 'tool_completed', callId, summary: '业务操作完成' });
        eventBus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_WORKING,
              timestamp: now(),
              message: makeAgentMessage(contextId, taskId, [
                {
                  content: {
                    $case: 'text',
                    value: String(logicResult.output.summary ?? '已获得结果。'),
                  },
                  filename: '',
                  mediaType: 'text/plain',
                  metadata: undefined,
                },
              ]),
            },
            metadata: undefined,
          }),
        );
        let nextComputed = { ...logicResult, cachedAt: Date.now() };

        const apiKey = (process.env.DEEPSEEK_API_KEY || '').trim();
        const profile = TEST_AGENT_PROFILES.find((p) => p.id === this.agentId);
        if (
          this.enableModelNarration &&
          apiKey &&
          process.env.DISABLE_LLM_BUSINESS_AGENTS !== 'true' &&
          profile?.systemPrompt
        ) {
          try {
            const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').trim();
            const { content } = await streamOpenAIChatCompletion({
              baseUrl,
              apiKey,
              model: profile.model || 'deepseek-chat',
              temperature: 0.3,
              maxTokens: 180,
              signal: controller.signal,
              messages: [
                { role: 'system', content: profile.systemPrompt },
                {
                  role: 'user',
                  content: `当前为第 ${attempt} 轮执行，真实业务系统返回结果如下：\n${JSON.stringify(nextComputed.output, null, 2)}\n请给出本轮专业中文汇报。`,
                },
              ],
              onDelta: (delta) => {
                if (controller.signal.aborted) return;
                eventBus.publish(
                  AgentEvent.statusUpdate({
                    taskId,
                    contextId,
                    status: {
                      state: TaskState.TASK_STATE_WORKING,
                      message: makeAgentMessage(contextId, taskId, [
                        {
                          content: { $case: 'text', value: delta },
                          filename: '',
                          mediaType: 'text/plain',
                          metadata: undefined,
                        },
                      ]),
                      timestamp: now(),
                    },
                    metadata: undefined,
                  }),
                );
              },
            });
            if (content.trim()) {
              nextComputed = {
                ...nextComputed,
                output: {
                  ...nextComputed.output,
                  summary: content.trim(),
                  llmModel: profile.model || 'deepseek-chat',
                },
              };
            }
          } catch (llmErr) {
            if (controller.signal.aborted) {
              throw llmErr;
            }
            console.warn(
              `[agent-test-service] LLM enrichment failed for ${this.agentId}, falling back to deterministic summary:`,
              llmErr instanceof Error ? llmErr.message : String(llmErr),
            );
          }
        }

        computed = nextComputed;
        this.idempotencyCache.set(idempotencyKey, computed);
      }

      if (controller.signal.aborted) {
        throw new Error('Task cancelled');
      }

      if (computed.artifact) {
        eventBus.publish(
          AgentEvent.artifactUpdate({
            taskId,
            contextId,
            artifact: {
              artifactId: crypto.randomUUID(),
              name: computed.artifact.name,
              description: `Generated by ${this.agentId} (rev/v${computed.artifact.version})`,
              parts: [
                {
                  content: { $case: 'text', value: computed.artifact.content },
                  filename: computed.artifact.name,
                  mediaType: 'text/markdown',
                  metadata: undefined,
                },
              ],
              metadata: { version: computed.artifact.version, mimeType: 'text/markdown' },
              extensions: [],
            },
            append: false,
            lastChunk: true,
            metadata: undefined,
          }),
        );
      }

      await delay(Math.min(delayMs, 40));

      eventBus.publish(
        AgentEvent.statusUpdate({
          taskId,
          contextId,
          status: {
            state: TaskState.TASK_STATE_COMPLETED,
            message: makeAgentMessage(contextId, taskId, [
              {
                content: { $case: 'data', value: computed.output },
                filename: '',
                mediaType: 'application/json',
                metadata: undefined,
              },
              {
                content: { $case: 'text', value: JSON.stringify(computed.output) },
                filename: '',
                mediaType: 'text/plain',
                metadata: undefined,
              },
            ]),
            timestamp: now(),
          },
          metadata: undefined,
        }),
      );
      eventBus.finished();
    } catch (err) {
      if (controller.signal.aborted) {
        eventBus.publish(
          AgentEvent.statusUpdate({
            taskId,
            contextId,
            status: {
              state: TaskState.TASK_STATE_CANCELED,
              message: undefined,
              timestamp: now(),
            },
            metadata: undefined,
          }),
        );
        eventBus.finished();
      } else {
        throw err;
      }
    } finally {
      this.activeTasks.delete(taskId);
    }
  }

  async cancelTask(taskId: string, eventBus: ExecutionEventBus): Promise<void> {
    const active = this.activeTasks.get(taskId);
    if (active) {
      active.controller.abort();
    }
    eventBus.publish(
      AgentEvent.statusUpdate({
        taskId,
        contextId: active?.contextId ?? taskId,
        status: {
          state: TaskState.TASK_STATE_CANCELED,
          message: undefined,
          timestamp: new Date().toISOString(),
        },
        metadata: undefined,
      }),
    );
    eventBus.finished();
  }

  private readonly collaborationBarriers = new Map<
    string,
    { arrived: Set<string>; release: () => void; ready: Promise<void> }
  >();

  private async runBusinessLogic(params: {
    runId: string;
    attempt: number;
    idempotencyKey: string;
    inputs: Record<string, unknown>;
    forceFail: boolean;
  }): Promise<{
    output: Record<string, unknown>;
    artifact?: { name: string; content: string; version: number };
  }> {
    if (this.agentId === 'collaboration-supervisor') {
      return {
        output:
          Number(params.inputs.turn) === 1
            ? {
                action: 'delegate',
                mode: 'parallel',
                tasks: [
                  { agentId: 'collaboration-worker', instruction: 'A' },
                  { agentId: 'collaboration-worker', instruction: 'B' },
                ],
              }
            : {
                action: 'finish',
                output: { summary: '协作完成', results: params.inputs.delegations },
              },
      };
    }
    if (this.agentId === 'collaboration-worker') {
      const member = String(params.inputs.delegationInstruction);
      let barrier = this.collaborationBarriers.get(params.runId);
      if (!barrier) {
        let release!: () => void;
        const ready = new Promise<void>((resolve) => {
          release = resolve;
        });
        barrier = { arrived: new Set(), release, ready };
        this.collaborationBarriers.set(params.runId, barrier);
      }
      barrier.arrived.add(member);
      if (barrier.arrived.size === 2) barrier.release();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          barrier.ready,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Parallel barrier timed out: sibling never arrived')),
              3000,
            );
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
        this.collaborationBarriers.delete(params.runId);
      }
      // Keep the real B-finished/A-running window observable by browser tests.
      if (member === 'A') await delay(2000);
      return {
        output: { summary: `成员 ${member} 已完成核验`, member },
        artifact: { name: `report-${member}.md`, content: `成员 ${member} 的独立产物`, version: 1 },
      };
    }
    const batchId = String(params.inputs.batchId ?? 'BATCH-2026-001');

    if (this.agentId === 'data-calculation-agent') {
      const resp = await fetch(
        `${this.baseUrl}/mock-systems/outbound/batches/${encodeURIComponent(batchId)}?runId=${encodeURIComponent(params.runId)}`,
      );
      if (!resp.ok) throw new Error(`Mock outbound system error: HTTP ${resp.status}`);
      const batch = (await resp.json()) as OutboundBatchState;

      let totalShippedQty = 0;
      let totalBilledQty = 0;
      let totalAmount = 0;
      const abnormalItems: Array<{
        sku: string;
        shippedQty: number;
        billedQty: number;
        diff: number;
      }> = [];

      for (const item of batch.items) {
        totalShippedQty += item.shippedQty;
        totalBilledQty += item.billedQty;
        totalAmount += item.shippedQty * item.unitPrice;
        if (item.shippedQty !== item.billedQty) {
          abnormalItems.push({
            sku: item.sku,
            shippedQty: item.shippedQty,
            billedQty: item.billedQty,
            diff: item.shippedQty - item.billedQty,
          });
        }
      }

      const discrepancyRate =
        totalShippedQty > 0
          ? Number((Math.abs(totalShippedQty - totalBilledQty) / totalShippedQty).toFixed(4))
          : 0;

      const summary = `批次 ${batchId} (数据版本 v${batch.dataRevision})：实发 ${totalShippedQty}，开票 ${totalBilledQty}，差异率 ${(discrepancyRate * 100).toFixed(2)}%，异常行 ${abnormalItems.length} 条。`;

      const lines = batch.items
        .map((i) => `| ${i.sku} | ${i.name} | ${i.shippedQty} | ${i.billedQty} | ¥${i.unitPrice} |`)
        .join('\n');

      return {
        output: {
          batchId,
          dataRevision: batch.dataRevision,
          totalShippedQty,
          totalBilledQty,
          totalAmount,
          discrepancyRate,
          abnormalItems,
          summary,
        },
        artifact: {
          name: `calc-report-v${batch.dataRevision}.md`,
          content: `# 出库数据核算报告 (v${batch.dataRevision})\n\n- 批次号: ${batchId}\n- 差异率: ${(discrepancyRate * 100).toFixed(2)}%\n- 摘要: ${summary}\n\n| SKU | 名称 | 实发 | 开票 | 单价 |\n| --- | --- | ---: | ---: | ---: |\n${lines}`,
          version: batch.dataRevision,
        },
      };
    }

    if (this.agentId === 'maintenance-agent') {
      const calcOutput = (params.inputs.calcOutput ?? {}) as Record<string, unknown>;
      const discrepancyRate = Number(calcOutput.discrepancyRate ?? 1);
      const abnormalItems = Array.isArray(calcOutput.abnormalItems) ? calcOutput.abnormalItems : [];
      const dataRevision = Number(calcOutput.dataRevision ?? 1);

      const passed = !params.forceFail && discrepancyRate <= 0.02 && abnormalItems.length === 0;

      if (!passed) {
        // Trigger outbound ledger maintenance sync so next calc round fetches updated data
        await fetch(
          `${this.baseUrl}/mock-systems/outbound/batches/${encodeURIComponent(batchId)}/sync`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ runId: params.runId, reason: 'maintenance-reconcile' }),
          },
        );

        const issues = abnormalItems.map((item) => {
          const rec = item as Record<string, unknown>;
          return `${String(rec.sku)}: 实发 ${String(rec.shippedQty)} ≠ 开票 ${String(rec.billedQty)}`;
        });
        const feedback = `核验不通过（差异率 ${(discrepancyRate * 100).toFixed(2)}% > 2%）：发现 ${issues.join('；')}。已触发出库台账同步，请重新获取最新数据并再次计算。`;

        return {
          output: {
            passed: false,
            feedback,
            issues,
            dataRevision,
          },
          artifact: {
            name: `maintain-check-v${dataRevision}.md`,
            content: `# 维护核验结果 (v${dataRevision})\n\n- 结论: **不通过**\n- 反馈: ${feedback}`,
            version: dataRevision,
          },
        };
      }

      const feedback = `核验通过（数据版本 v${dataRevision}）：差异率 ${(discrepancyRate * 100).toFixed(2)}% 符合阈值，无异常明细行。`;
      return {
        output: {
          passed: true,
          feedback,
          issues: [],
          dataRevision,
        },
        artifact: {
          name: `maintain-check-v${dataRevision}.md`,
          content: `# 维护核验结果 (v${dataRevision})\n\n- 结论: **通过**\n- 反馈: ${feedback}`,
          version: dataRevision,
        },
      };
    }

    if (this.agentId === 'approval-agent') {
      const calcOutput = (params.inputs.calcOutput ?? {}) as Record<string, unknown>;
      const dataRevision = Number(calcOutput.dataRevision ?? 1);
      const applicant = String(params.inputs.applicant ?? '业务专员');
      const summary = `出库批次 ${batchId}（v${dataRevision}）核算与维护核验已通过，差异率 ${Number(calcOutput.discrepancyRate ?? 0) * 100}%。`;

      const resp = await fetch(`${this.baseUrl}/mock-systems/approvals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey: params.idempotencyKey,
          batchId,
          runId: params.runId,
          applicant,
          dataRevision,
          summary,
        }),
      });
      if (!resp.ok) throw new Error(`Mock approval system error: HTTP ${resp.status}`);
      const approval = (await resp.json()) as {
        approvalId: string;
        status: string;
        idempotentReused: boolean;
      };

      return {
        output: {
          approvalId: approval.approvalId,
          status: approval.status,
          idempotentReused: approval.idempotentReused,
          summary,
        },
        artifact: {
          name: `approval-slip-${approval.approvalId}.md`,
          content: `# 审批发起回执\n\n- 审批单号: ${approval.approvalId}\n- 状态: ${approval.status}\n- 幂等复用: ${approval.idempotentReused}\n- 摘要: ${summary}`,
          version: 1,
        },
      };
    }

    return { output: { ok: true } };
  }
}
