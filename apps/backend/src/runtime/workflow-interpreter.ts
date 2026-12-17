import crypto from 'node:crypto';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { and, eq, notInArray } from 'drizzle-orm';
import { evaluateFeelBoolean } from '@studio/expression-engine';
import {
  renderInstructionTemplate,
  resolveBinding,
  type RuntimeVariableContext,
} from '@studio/variable-engine';
import type { WorkflowDSL, WorkflowEdge, WorkflowNode } from '@studio/workflow-dsl';
import type { ArtifactRefDto } from '@studio/contracts';
import type { AgentArtifactPayload } from '@studio/agent-protocol';
import { AgentInvocationCancelledError } from '../adapters/a2a-agent.adapter.js';
import { artifacts, humanTasks, nodeAttempts, nodeExecutions, workflowRuns } from '../db/schema.js';
import { DeltaBatcher } from './delta-batcher.js';
import { getRuntimeBridge } from './runtime-bridge.js';

export interface RunWorkflowPayload {
  runId: string;
  workflowId: string;
  workflowVersionId: string;
  dsl: WorkflowDSL;
  input: Record<string, unknown>;
}

interface StepNodeResult {
  output: Record<string, unknown>;
  artifacts: ArtifactRefDto[];
  nextNodeId?: string;
  traversedEdgeId?: string;
}

async function isRunCancellingOrCancelled(runId: string): Promise<boolean> {
  const { db } = getRuntimeBridge();
  const [row] = await db
    .select({ status: workflowRuns.status })
    .from(workflowRuns)
    .where(eq(workflowRuns.id, runId))
    .limit(1);
  return row?.status === 'cancelling' || row?.status === 'cancelled';
}

async function invokeAgentWithPersistence(params: {
  runId: string;
  nodeId: string;
  attempt: number;
  branchKey?: string;
  agentId: string;
  sessionCode: string;
  idempotencyKey: string;
  instruction: string;
  inputs: Record<string, unknown>;
  artifacts: AgentArtifactPayload[];
  outputSchema: Extract<WorkflowNode, { type: 'agent' }>['config']['outputSchema'];
  timeoutMs: number;
  createdArtifacts: ArtifactRefDto[];
}) {
  const { db, eventStore, sessionManager, agentAdapter } = getRuntimeBridge();
  if (await isRunCancellingOrCancelled(params.runId)) {
    throw new AgentInvocationCancelledError(`Run ${params.runId} is cancelling or cancelled`);
  }

  const deltaBatcher = new DeltaBatcher({
    flushIntervalMs: 100,
    maxChars: 256,
    onFlush: async (chunk) => {
      await eventStore.appendEvent({
        runId: params.runId,
        nodeId: params.nodeId,
        attempt: params.attempt,
        branchKey: params.branchKey,
        type: 'node.output.delta',
        payload: { delta: chunk },
      });
    },
  });

  return sessionManager.withSessionLock(params.sessionCode, params.runId, async () => {
    let primaryError: unknown = null;
    try {
      return await agentAdapter.invoke(
        {
          idempotencyKey: params.idempotencyKey,
          runId: params.runId,
          nodeId: params.nodeId,
          attempt: params.attempt,
          agentId: params.agentId,
          sessionCode: params.sessionCode,
          instruction: params.instruction,
          inputs: params.inputs,
          artifacts: params.artifacts,
          outputSchema: params.outputSchema,
          timeoutMs: params.timeoutMs,
        },
        async (ev) => {
          if (ev.type === 'delta') {
            deltaBatcher.push(ev.text);
          } else if (ev.type === 'tool_started' || ev.type === 'tool_completed') {
            // Keep text before a real tool boundary ahead of the tool event.
            await deltaBatcher.flush();
            await eventStore.appendEvent({
              runId: params.runId,
              nodeId: params.nodeId,
              attempt: params.attempt,
              branchKey: params.branchKey,
              type: ev.type === 'tool_started' ? 'node.tool.started' : 'node.tool.completed',
              payload:
                ev.type === 'tool_started'
                  ? { callId: ev.callId, toolName: ev.toolName }
                  : { callId: ev.callId, summary: ev.summary },
            });
          } else if (ev.type === 'artifact') {
            await deltaBatcher.flush();
            const artId = crypto.randomUUID();
            const dto: ArtifactRefDto = {
              artifactId: artId,
              runId: params.runId,
              nodeId: params.nodeId,
              attempt: params.attempt,
              name: ev.artifact.name,
              mimeType: ev.artifact.mimeType,
              sizeBytes: Buffer.byteLength(ev.artifact.content, 'utf8'),
              version: ev.artifact.version ?? params.attempt,
              previewText: ev.artifact.content,
            };
            params.createdArtifacts.push(dto);

            await db.insert(artifacts).values({
              id: artId,
              runId: params.runId,
              nodeId: params.nodeId,
              attempt: params.attempt,
              name: dto.name,
              mimeType: dto.mimeType,
              sizeBytes: dto.sizeBytes,
              version: dto.version,
              contentText: ev.artifact.content,
            });

            await eventStore.appendEvent({
              runId: params.runId,
              nodeId: params.nodeId,
              attempt: params.attempt,
              branchKey: params.branchKey,
              type: 'artifact.created',
              payload: { artifact: dto },
            });
          }
        },
      );
    } catch (err) {
      primaryError = err;
      throw err;
    } finally {
      if (primaryError) {
        await deltaBatcher.flush().catch((flushErr) => {
          console.error('[workflow-interpreter] deltaBatcher.flush failed during error cleanup:', flushErr);
        });
      } else {
        await deltaBatcher.flush();
      }
    }
  });
}

async function executeAgentNodeStep(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'agent' }>;
  attempt: number;
  branchKey?: string;
  ctx: RuntimeVariableContext;
}): Promise<StepNodeResult> {
  const { db, eventStore, sessionManager } = getRuntimeBridge();
  const { runId, node, attempt, branchKey, ctx } = params;
  const startedAt = Date.now();
  const nodeExecId = crypto.randomUUID();
  const agentId = node.config.agentRef.workbenchAgentId;

  const sessionCode = await sessionManager.resolveSessionCode({
    runId,
    nodeId: node.id,
    attempt,
    agentId,
    policy: node.config.sessionPolicy,
  });

  const instruction =
    node.config.instructionTemplate.kind === 'template'
      ? renderInstructionTemplate(node.config.instructionTemplate, ctx)
      : String(resolveBinding(node.config.instructionTemplate, ctx) ?? '');

  const resolvedInputs: Record<string, unknown> = {};
  for (const [k, expr] of Object.entries(node.config.inputBindings)) {
    resolvedInputs[k] = resolveBinding(expr, ctx);
  }

  const inputArtifacts: AgentArtifactPayload[] = [];
  for (const artExpr of node.config.artifactBindings) {
    const val = resolveBinding(artExpr, ctx);
    if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          inputArtifacts.push({
            name: String(rec.name ?? 'artifact.md'),
            mimeType: String(rec.mimeType ?? 'text/markdown'),
            content: String(rec.previewText ?? rec.content ?? ''),
            version: typeof rec.version === 'number' ? rec.version : 1,
          });
        }
      }
    }
  }

  await db.insert(nodeExecutions).values({
    id: nodeExecId,
    runId,
    nodeId: node.id,
    attempt,
    status: 'running',
    sessionCode,
    inputJson: { instruction, inputs: resolvedInputs },
  });

  await eventStore.appendEvent({
    runId,
    nodeId: node.id,
    attempt,
    branchKey,
    type: 'node.started',
    payload: {
      sessionCode,
      input: { instruction, inputs: resolvedInputs },
    },
  });

  const idempotencyKey = `${runId}:${node.id}:${attempt}`;
  await db.insert(nodeAttempts).values({
    id: crypto.randomUUID(),
    nodeExecutionId: nodeExecId,
    techAttempt: 1,
    status: 'running',
    idempotencyKey,
  });

  const createdArtifacts: ArtifactRefDto[] = [];

  try {
    const result = await invokeAgentWithPersistence({
      runId,
      nodeId: node.id,
      attempt,
      branchKey,
      agentId,
      sessionCode,
      idempotencyKey,
      instruction,
      inputs: resolvedInputs,
      artifacts: inputArtifacts,
      outputSchema: node.config.outputSchema,
      timeoutMs: node.config.executionPolicy.timeoutMs,
      createdArtifacts,
    });

    const durationMs = Date.now() - startedAt;
    await db
      .update(nodeExecutions)
      .set({
        status: 'succeeded',
        outputJson: result.output,
        finishedAt: new Date(),
      })
      .where(eq(nodeExecutions.id, nodeExecId));

    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      branchKey,
      type: 'node.completed',
      payload: {
        output: result.output,
        durationMs,
      },
    });

    return { output: result.output, artifacts: createdArtifacts };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(nodeExecutions)
      .set({
        status: 'failed',
        error: message,
        finishedAt: new Date(),
      })
      .where(eq(nodeExecutions.id, nodeExecId));

    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      branchKey,
      type: 'node.failed',
      payload: { error: message },
    });
    throw err;
  }
}

async function executeSupervisorNodeStep(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'supervisor' }>;
  attempt: number;
  ctx: RuntimeVariableContext;
}): Promise<StepNodeResult> {
  const { db, eventStore, sessionManager } = getRuntimeBridge();
  const { runId, node, attempt, ctx } = params;
  const startedAt = Date.now();
  const nodeExecId = crypto.randomUUID();
  const supervisorAgentId = node.config.supervisorAgentRef.workbenchAgentId;
  const sessionCode = await sessionManager.resolveSessionCode({
    runId,
    nodeId: node.id,
    attempt,
    agentId: supervisorAgentId,
    policy: {
      mode: 'reuse_within_run',
      concurrencyMode: 'queue',
      isolationBoundary: 'run',
    },
  });
  const goal =
    node.config.goalTemplate.kind === 'template'
      ? renderInstructionTemplate(node.config.goalTemplate, ctx)
      : String(resolveBinding(node.config.goalTemplate, ctx) ?? '');

  await db.insert(nodeExecutions).values({
    id: nodeExecId,
    runId,
    nodeId: node.id,
    attempt,
    status: 'running',
    sessionCode,
    inputJson: {
      goal,
      supervisorAgentId,
      memberAgents: node.config.memberAgents.map((m) => m.agentRef.workbenchAgentId),
    },
  });

  await eventStore.appendEvent({
    runId,
    nodeId: node.id,
    attempt,
    type: 'node.started',
    payload: {
      sessionCode,
      input: { goal, supervisorAgentId },
    },
  });

  const baseIdempotencyKey = `${runId}:${node.id}:${attempt}`;
  await db.insert(nodeAttempts).values({
    id: crypto.randomUUID(),
    nodeExecutionId: nodeExecId,
    techAttempt: 1,
    status: 'running',
    idempotencyKey: baseIdempotencyKey,
  });

  const createdArtifacts: ArtifactRefDto[] = [];
  const memberCallCounts = new Map<string, number>();
  const delegations: Array<{
    turn: number;
    memberAgentId: string;
    instruction: string;
    output: Record<string, unknown>;
  }> = [];

  try {
    let finalOutput: Record<string, unknown> = {};
    for (let turn = 1; turn <= node.config.maxTurns; turn += 1) {
      const supInstruction = [
        goal,
        `可用协作成员: ${node.config.memberAgents
          .map((m) => `${m.agentRef.workbenchAgentId} (${m.roleDesc})`)
          .join('; ')}`,
        delegations.length > 0
          ? `已完成委派记录: ${JSON.stringify(delegations)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const supResult = await invokeAgentWithPersistence({
        runId,
        nodeId: node.id,
        attempt,
        agentId: supervisorAgentId,
        sessionCode,
        idempotencyKey: `${baseIdempotencyKey}:sup:${turn}`,
        instruction: supInstruction,
        inputs: {
          goal,
          turn,
          delegations,
          members: node.config.memberAgents,
        },
        artifacts: [],
        outputSchema: node.config.outputSchema,
        timeoutMs: node.config.executionPolicy.timeoutMs,
        createdArtifacts,
      });

      finalOutput = { ...supResult.output, delegations };
      const delegateTo =
        typeof supResult.output.delegateTo === 'string'
          ? supResult.output.delegateTo
          : undefined;
      const done = supResult.output.done === true || !delegateTo;

      if (done) {
        break;
      }

      const memberSpec = node.config.memberAgents.find(
        (m) => m.agentRef.workbenchAgentId === delegateTo,
      );
      if (!memberSpec) {
        break;
      }

      const used = memberCallCounts.get(delegateTo) ?? 0;
      if (memberSpec.maxCalls !== undefined && used >= memberSpec.maxCalls) {
        break;
      }
      memberCallCounts.set(delegateTo, used + 1);

      const memberInstruction =
        typeof supResult.output.taskInstruction === 'string' &&
        supResult.output.taskInstruction.length > 0
          ? supResult.output.taskInstruction
          : goal;

      await eventStore.appendEvent({
        runId,
        nodeId: node.id,
        attempt,
        type: 'node.output.delta',
        payload: { delta: `\n[Supervisor -> ${delegateTo}] ${memberInstruction}\n` },
      });

      const memberSession = await sessionManager.resolveSessionCode({
        runId,
        nodeId: `${node.id}:${delegateTo}`,
        attempt,
        agentId: delegateTo,
        policy: {
      mode: 'reuse_within_run',
      concurrencyMode: 'queue',
      isolationBoundary: 'run',
    },
      });
      const memberResult = await invokeAgentWithPersistence({
        runId,
        nodeId: node.id,
        attempt,
        agentId: delegateTo,
        sessionCode: memberSession,
        idempotencyKey: `${baseIdempotencyKey}:mem:${turn}:${delegateTo}`,
        instruction: memberInstruction,
        inputs: {
          goal,
          supervisorTurn: turn,
          delegationInstruction: memberInstruction,
        },
        artifacts: [],
        outputSchema: [],
        timeoutMs: node.config.executionPolicy.timeoutMs,
        createdArtifacts,
      });

      delegations.push({
        turn,
        memberAgentId: delegateTo,
        instruction: memberInstruction,
        output: memberResult.output,
      });
      finalOutput = { ...supResult.output, delegations };
    }

    const durationMs = Date.now() - startedAt;
    await db
      .update(nodeExecutions)
      .set({
        status: 'succeeded',
        outputJson: finalOutput,
        finishedAt: new Date(),
      })
      .where(eq(nodeExecutions.id, nodeExecId));

    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      type: 'node.completed',
      payload: {
        output: finalOutput,
        durationMs,
      },
    });

    return { output: finalOutput, artifacts: createdArtifacts };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .update(nodeExecutions)
      .set({
        status: 'failed',
        error: message,
        finishedAt: new Date(),
      })
      .where(eq(nodeExecutions.id, nodeExecId));

    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      type: 'node.failed',
      payload: { error: message },
    });
    throw err;
  }
}

async function createHumanTaskStep(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'human' }>;
  attempt: number;
  ctx: RuntimeVariableContext;
}): Promise<{ taskId: string; resumeTopic: string }> {
  const { db, eventStore } = getRuntimeBridge();
  const { runId, node, attempt, ctx } = params;
  const taskId = crypto.randomUUID();
  const resumeTopic = `human:${taskId}`;

  const prompt =
    node.config.promptTemplate?.kind === 'template'
      ? renderInstructionTemplate(node.config.promptTemplate, ctx)
      : `请处理人工节点: ${node.label}`;

  const resolvedContext: Record<string, unknown> = {};
  for (const [k, expr] of Object.entries(node.config.contextBindings)) {
    resolvedContext[k] = resolveBinding(expr, ctx);
  }

  await db.insert(humanTasks).values({
    id: taskId,
    runId,
    nodeId: node.id,
    nodeLabel: node.label,
    attempt,
    resumeTopic,
    status: 'pending',
    prompt,
    formSchema: node.config.formSchema,
    contextJson: resolvedContext,
  });

  await db
    .update(workflowRuns)
    .set({ status: 'waiting_human' })
    .where(eq(workflowRuns.id, runId));

  await eventStore.appendEvent({
    runId,
    nodeId: node.id,
    attempt,
    type: 'human.waiting',
    payload: {
      taskId,
      prompt,
      formSchema: node.config.formSchema,
      context: resolvedContext,
    },
  });

  return { taskId, resumeTopic };
}

async function resolveHumanTaskStep(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'human' }>;
  attempt: number;
  taskId: string;
  response: Record<string, unknown>;
}): Promise<void> {
  const { db, eventStore } = getRuntimeBridge();
  await db
    .update(workflowRuns)
    .set({ status: 'running' })
    .where(eq(workflowRuns.id, params.runId));

  await eventStore.appendEvent({
    runId: params.runId,
    nodeId: params.node.id,
    attempt: params.attempt,
    type: 'human.resolved',
    payload: {
      taskId: params.taskId,
      response: params.response,
    },
  });
}

async function emitLifecycleEventStep(input: {
  runId: string;
  type:
    | 'workflow.started'
    | 'workflow.completed'
    | 'workflow.failed'
    | 'node.started'
    | 'node.completed'
    | 'edge.traversed';
  nodeId?: string;
  attempt?: number;
  payload?: Record<string, unknown>;
}): Promise<void> {
  const { db, eventStore } = getRuntimeBridge();
  if (
    (input.type === 'workflow.started' ||
      input.type === 'workflow.completed' ||
      input.type === 'workflow.failed') &&
    (await isRunCancellingOrCancelled(input.runId))
  ) {
    return;
  }

  await eventStore.appendEvent(input);

  if (input.type === 'workflow.started') {
    await db
      .update(workflowRuns)
      .set({ status: 'running' })
      .where(
        and(
          eq(workflowRuns.id, input.runId),
          notInArray(workflowRuns.status, ['cancelling', 'cancelled']),
        ),
      );
  } else if (input.type === 'workflow.completed') {
    await db
      .update(workflowRuns)
      .set({
        status: 'completed',
        outputJson: (input.payload?.output as Record<string, unknown>) ?? {},
        finishedAt: new Date(),
      })
      .where(
        and(
          eq(workflowRuns.id, input.runId),
          notInArray(workflowRuns.status, ['cancelling', 'cancelled']),
        ),
      );
  } else if (input.type === 'workflow.failed') {
    await db
      .update(workflowRuns)
      .set({
        status: 'failed',
        error: String(input.payload?.error ?? 'Workflow failed'),
        finishedAt: new Date(),
      })
      .where(
        and(
          eq(workflowRuns.id, input.runId),
          notInArray(workflowRuns.status, ['cancelling', 'cancelled']),
        ),
      );
  }
}

async function runInterpreterImpl(payload: RunWorkflowPayload): Promise<Record<string, unknown>> {
  const { runId, dsl, input } = payload;
  const nodeMap = new Map<string, WorkflowNode>(dsl.nodes.map((n) => [n.id, n]));
  const outEdgesMap = new Map<string, WorkflowEdge[]>();
  for (const edge of dsl.edges) {
    const list = outEdgesMap.get(edge.source) ?? [];
    list.push(edge);
    outEdgesMap.set(edge.source, list);
  }

  const ctx: RuntimeVariableContext = {
    start: input,
    nodes: {},
    state: { reworkCount: 0 },
  };
  const attemptCounts = new Map<string, number>();
  const reworkCounts = new Map<string, number>();

  await DBOS.runStep(
    () => emitLifecycleEventStep({ runId, type: 'workflow.started', payload: { input } }),
    { name: 'workflow-started' },
  );

  const startNode = dsl.nodes.find((n) => n.type === 'start');
  if (!startNode) {
    throw new Error('Workflow missing start node');
  }

  try {
    let currentNodeId: string | undefined = startNode.id;

    while (currentNodeId) {
      const cancelled = await DBOS.runStep(() => isRunCancellingOrCancelled(runId), {
        name: `check-cancelled-${currentNodeId}`,
      });
      if (cancelled) {
        return { cancelled: true };
      }

      const node = nodeMap.get(currentNodeId);
      if (!node) throw new Error(`Node not found: ${currentNodeId}`);

      const attempt = (attemptCounts.get(node.id) ?? 0) + 1;
      attemptCounts.set(node.id, attempt);

      if (node.type === 'start') {
        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.started',
              nodeId: node.id,
              attempt,
              payload: { input },
            }),
          { name: `start-enter-${node.id}` },
        );
        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.completed',
              nodeId: node.id,
              attempt,
              payload: { output: input, durationMs: 1 },
            }),
          { name: `start-exit-${node.id}` },
        );
        const nextEdge = (outEdgesMap.get(node.id) ?? [])[0];
        if (nextEdge) {
          await DBOS.runStep(
            () =>
              emitLifecycleEventStep({
                runId,
                type: 'edge.traversed',
                payload: { edgeId: nextEdge.id },
              }),
            { name: `edge-${nextEdge.id}-${attempt}` },
          );
        }
        currentNodeId = nextEdge?.target;
        continue;
      }

      if (node.type === 'agent') {
        const res = await DBOS.runStep(
          () => executeAgentNodeStep({ runId, node, attempt, ctx }),
          { name: `agent-${node.id}-${attempt}` },
        );
        ctx.nodes[node.id] = {
          output: res.output,
          artifacts: res.artifacts as unknown as Array<Record<string, unknown>>,
        };

        const nextEdge = (outEdgesMap.get(node.id) ?? [])[0];
        if (nextEdge) {
          await DBOS.runStep(
            () =>
              emitLifecycleEventStep({
                runId,
                type: 'edge.traversed',
                payload: { edgeId: nextEdge.id },
              }),
            { name: `edge-${nextEdge.id}-${attempt}` },
          );
        }
        currentNodeId = nextEdge?.target;
        continue;
      }

      if (node.type === 'parallel') {
        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.started',
              nodeId: node.id,
              attempt,
            }),
          { name: `parallel-enter-${node.id}-${attempt}` },
        );

        const branchEdges = outEdgesMap.get(node.id) ?? [];
        // Reserve DBOS step IDs deterministically before Promise.all
        const branchPlans = branchEdges.map((edge) => ({
          edge,
          targetNode: nodeMap.get(edge.target),
          edgeRes: DBOS.reserveStep(),
          execRes: DBOS.reserveStep(),
        }));

        const branchResults = await Promise.all(
          branchPlans.map(async ({ edge, targetNode, edgeRes, execRes }) => {
            if (!targetNode) throw new Error(`Missing parallel target ${edge.target}`);
            await edgeRes.run(
              () =>
                emitLifecycleEventStep({
                  runId,
                  type: 'edge.traversed',
                  payload: { edgeId: edge.id },
                }),
              { name: `parallel-edge-${edge.id}-${attempt}` },
            );

            const targetAttempt = (attemptCounts.get(targetNode.id) ?? 0) + 1;
            attemptCounts.set(targetNode.id, targetAttempt);

            if (targetNode.type !== 'agent') {
              throw new Error(`Parallel branch only supports agent nodes in PoC: ${targetNode.id}`);
            }

            const result = await execRes.run(
              () =>
                executeAgentNodeStep({
                  runId,
                  node: targetNode,
                  attempt: targetAttempt,
                  branchKey: edge.sourcePort ?? targetNode.id,
                  ctx,
                }),
              { name: `parallel-agent-${targetNode.id}-${targetAttempt}` },
            );

            return { nodeId: targetNode.id, result };
          }),
        );

        const merged: Record<string, unknown> = {};
        for (const item of branchResults) {
          ctx.nodes[item.nodeId] = {
            output: item.result.output,
            artifacts: item.result.artifacts as unknown as Array<Record<string, unknown>>,
          };
          merged[item.nodeId] = item.result.output;
        }
        ctx.nodes[node.id] = { output: merged };

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.completed',
              nodeId: node.id,
              attempt,
              payload: { output: merged },
            }),
          { name: `parallel-exit-${node.id}-${attempt}` },
        );

        // Find common downstream join node from parallel branch targets
        const joinTargetIds = new Set<string>();
        for (const edge of branchEdges) {
          for (const nextEdge of outEdgesMap.get(edge.target) ?? []) {
            await DBOS.runStep(
              () =>
                emitLifecycleEventStep({
                  runId,
                  type: 'edge.traversed',
                  payload: { edgeId: nextEdge.id },
                }),
              { name: `join-edge-${nextEdge.id}-${attempt}` },
            );
            joinTargetIds.add(nextEdge.target);
          }
        }
        currentNodeId = Array.from(joinTargetIds)[0];
        continue;
      }

      if (node.type === 'condition') {
        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.started',
              nodeId: node.id,
              attempt,
            }),
          { name: `cond-enter-${node.id}-${attempt}` },
        );

        const feelContext: Record<string, unknown> = {
          start: ctx.start,
          state: ctx.state,
        };
        for (const [nId, data] of Object.entries(ctx.nodes)) {
          feelContext[nId] = { output: data.output ?? {} };
        }

        const sortedBranches = [...node.config.branches].sort((a, b) => a.priority - b.priority);
        let chosenPort = node.config.defaultBranchId;
        for (const branch of sortedBranches) {
          const evalRes = evaluateFeelBoolean(branch.condition.expression, feelContext);
          if (evalRes.ok && evalRes.matched) {
            chosenPort = branch.id;
            break;
          }
        }

        const outEdge = (outEdgesMap.get(node.id) ?? []).find((e) => e.sourcePort === chosenPort);
        if (!outEdge) {
          throw new Error(`Condition node ${node.id} matched port "${chosenPort}" with no outgoing edge`);
        }

        if (outEdge.isRework) {
          const count = (reworkCounts.get(outEdge.id) ?? 0) + 1;
          const maxRework = outEdge.maxReworkCount ?? 3;
          if (count > maxRework) {
            throw new Error(`Rework limit exceeded (${maxRework}) on edge ${outEdge.id}`);
          }
          reworkCounts.set(outEdge.id, count);
          ctx.state.reworkCount = count;
        }

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.completed',
              nodeId: node.id,
              attempt,
              payload: { output: { matchedBranch: chosenPort } },
            }),
          { name: `cond-exit-${node.id}-${attempt}` },
        );

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'edge.traversed',
              payload: { edgeId: outEdge.id },
            }),
          { name: `cond-edge-${outEdge.id}-${attempt}` },
        );

        currentNodeId = outEdge.target;
        continue;
      }

      if (node.type === 'human') {
        const task = await DBOS.runStep(
          () => createHumanTaskStep({ runId, node, attempt, ctx }),
          { name: `human-create-${node.id}-${attempt}` },
        );

        const humanResponse = await DBOS.recv<Record<string, unknown>>(task.resumeTopic, {
          timeoutSeconds: node.config.timeoutSeconds,
        });

        if (!humanResponse) {
          throw new Error(`Human task ${task.taskId} timed out after ${node.config.timeoutSeconds}s`);
        }

        await DBOS.runStep(
          () =>
            resolveHumanTaskStep({
              runId,
              node,
              attempt,
              taskId: task.taskId,
              response: humanResponse,
            }),
          { name: `human-resolve-${node.id}-${attempt}` },
        );

        ctx.nodes[node.id] = { output: humanResponse };
        const nextEdge = (outEdgesMap.get(node.id) ?? [])[0];
        if (nextEdge) {
          await DBOS.runStep(
            () =>
              emitLifecycleEventStep({
                runId,
                type: 'edge.traversed',
                payload: { edgeId: nextEdge.id },
              }),
            { name: `human-edge-${nextEdge.id}-${attempt}` },
          );
        }
        currentNodeId = nextEdge?.target;
        continue;
      }

      if (node.type === 'end') {
        const finalOutput: Record<string, unknown> = {};
        for (const out of node.config.outputs) {
          finalOutput[out.key] = resolveBinding(out.value, ctx);
        }

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.started',
              nodeId: node.id,
              attempt,
            }),
          { name: `end-enter-${node.id}-${attempt}` },
        );

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'node.completed',
              nodeId: node.id,
              attempt,
              payload: { output: finalOutput },
            }),
          { name: `end-exit-${node.id}-${attempt}` },
        );

        await DBOS.runStep(
          () =>
            emitLifecycleEventStep({
              runId,
              type: 'workflow.completed',
              payload: { output: finalOutput },
            }),
          { name: `workflow-completed` },
        );

        return finalOutput;
      }

      if (node.type === 'supervisor') {
        const res = await DBOS.runStep(
          () => executeSupervisorNodeStep({ runId, node, attempt, ctx }),
          { name: `supervisor-${node.id}-${attempt}` },
        );
        ctx.nodes[node.id] = {
          output: res.output,
          artifacts: res.artifacts as unknown as Array<Record<string, unknown>>,
        };

        const nextEdge = (outEdgesMap.get(node.id) ?? [])[0];
        if (nextEdge) {
          await DBOS.runStep(
            () =>
              emitLifecycleEventStep({
                runId,
                type: 'edge.traversed',
                payload: { edgeId: nextEdge.id },
              }),
            { name: `edge-${nextEdge.id}-${attempt}` },
          );
        }
        currentNodeId = nextEdge?.target;
        continue;
      }

      throw new Error(`Unsupported node type in PoC interpreter: ${node.type}`);
    }

    return {};
  } catch (err) {
    const isCancelled =
      err instanceof AgentInvocationCancelledError ||
      (await isRunCancellingOrCancelled(runId).catch(() => false));
    if (isCancelled) {
      return { cancelled: true };
    }
    const message = err instanceof Error ? err.message : String(err);
    await DBOS.runStep(
      () =>
        emitLifecycleEventStep({
          runId,
          type: 'workflow.failed',
          payload: { error: message },
        }),
      { name: `workflow-failed` },
    );
    throw err;
  }
}

export const executeStudioWorkflow = DBOS.registerWorkflow(runInterpreterImpl, {
  name: 'executeStudioWorkflow',
});
