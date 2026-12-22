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
import {
  truncateInputSummary,
  truncatePreviewText,
  type ArtifactRefDto,
  type InvocationIdentity,
  type CollaborationPlan,
} from '@studio/contracts';
import {
  parseSupervisorDecision,
  type AgentArtifactPayload,
  type AgentInvocationResult,
} from '@studio/agent-protocol';
import { Ajv } from 'ajv';
import { AgentInvocationCancelledError } from '../adapters/a2a-agent.adapter.js';
import { humanTasks, nodeAttempts, nodeExecutions, workflowRuns } from '../db/schema.js';
import { DeltaBatcher } from './delta-batcher.js';
import { getRuntimeBridge, type ConversationWakeupPayload } from './runtime-bridge.js';

async function notifyConversationWakeupStep(payload: ConversationWakeupPayload): Promise<void> {
  const { onConversationWakeup } = getRuntimeBridge();
  if (!onConversationWakeup) return;
  await onConversationWakeup(payload);
}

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
  return (
    row?.status === 'cancelling' || row?.status === 'cancelled' || row?.status === 'cancel_failed'
  );
}

function occurrenceId(runId: string, nodeId: string, attempt: number): string {
  return JSON.stringify([runId, nodeId, attempt]);
}

function invocationIdentity(params: {
  runId: string;
  nodeId: string;
  attempt: number;
  agentId: string;
  name: string;
  role: InvocationIdentity['role'];
  suffix?: string;
  groupId?: string;
  parentInvocationId?: string;
  ordinal?: number;
  supervisorTurn?: number;
}): InvocationIdentity {
  const nodeExecutionId = occurrenceId(params.runId, params.nodeId, params.attempt);
  const { nodeId, attempt, agentId, name, role, groupId, parentInvocationId } = params;
  return {
    invocationId: JSON.stringify([nodeExecutionId, params.suffix ?? 'agent', 1]),
    nodeExecutionId,
    nodeId,
    attempt,
    techAttempt: 1,
    agentId,
    name,
    role,
    groupId,
    parentInvocationId,
    ordinal: params.ordinal,
    supervisorTurn: params.supervisorTurn,
  };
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
  identity: InvocationIdentity;
}): Promise<AgentInvocationResult> {
  const { eventStore, sessionManager, agentAdapter } = getRuntimeBridge();
  if (await isRunCancellingOrCancelled(params.runId)) {
    throw new AgentInvocationCancelledError(`Run ${params.runId} is cancelling or cancelled`);
  }

  const { invocationId } = params.identity;
  const scope = {
    runId: params.runId,
    nodeId: params.nodeId,
    attempt: params.attempt,
    branchKey: params.branchKey,
  };
  const emit = (
    type:
      | 'invocation.started'
      | 'invocation.accepted'
      | 'invocation.completed'
      | 'invocation.failed'
      | 'invocation.cancelled',
    payload: Record<string, unknown>,
  ) =>
    eventStore.appendEvent({
      ...scope,
      eventId: `${invocationId}:${type}`,
      type,
      payload,
    });

  return sessionManager.withSessionLock(params.sessionCode, params.runId, async () => {
    if (await isRunCancellingOrCancelled(params.runId))
      throw new AgentInvocationCancelledError('Run cancelled before invocation');
    // The event commit can outlive a DBOS checkpoint. Reuse a completed invocation;
    // an uncertain remote side effect is not safe to repeat without reconciliation.
    const prior = (await eventStore.getSnapshot(params.runId))?.invocations?.[invocationId];
    if (prior?.status === 'succeeded') {
      params.createdArtifacts.push(
        ...prior.parts.flatMap((p) => (p.kind === 'artifact' ? [p.artifact] : [])),
      );
      return {
        taskId: prior.taskId ?? '',
        contextId: prior.contextId ?? params.sessionCode,
        output: prior.output ?? {},
        rawText: prior.parts.map((p) => (p.kind === 'text' ? p.text : '')).join(''),
        artifacts: [],
      };
    }
    if (prior && prior.status !== 'queued') {
      const error =
        prior.error ?? 'Invocation interrupted: remote outcome unknown; reconcile before retrying';
      if (prior.status === 'running') await emit('invocation.failed', { invocationId, error });
      throw new Error(error);
    }
    const started = Date.now();
    await emit('invocation.started', {
      invocation: params.identity,
      input: truncateInputSummary({ instruction: params.instruction, inputs: params.inputs }),
    });
    let partOrdinal = 0;
    let textPartId = '';
    const newPart = () => `${invocationId}:part:${++partOrdinal}`;
    const toolParts = new Map<string, string>();
    const deltaBatcher = new DeltaBatcher({
      flushIntervalMs: 100,
      maxChars: 256,
      onFlush: async (delta) => {
        await eventStore.appendEvent({
          ...scope,
          type: 'node.output.delta',
          payload: { invocationId, partId: textPartId, delta },
        });
      },
    });
    try {
      const result = await agentAdapter.invoke(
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
            textPartId ||= newPart();
            deltaBatcher.push(ev.text);
            return;
          }
          if (ev.type === 'status') return;
          if (ev.type === 'accepted') {
            await emit('invocation.accepted', {
              invocationId,
              taskId: ev.taskId,
              contextId: ev.contextId,
            });
            return;
          }
          await deltaBatcher.flush();
          textPartId = '';
          if (ev.type === 'tool_started') {
            if (toolParts.has(ev.callId)) return;
            const partId = newPart();
            toolParts.set(ev.callId, partId);
            await eventStore.appendEvent({
              ...scope,
              type: 'node.tool.started',
              payload: { invocationId, partId, callId: ev.callId, toolName: ev.toolName },
            });
          } else if (ev.type === 'tool_completed') {
            const partId = toolParts.get(ev.callId);
            if (!partId) return; // Never fabricate a missing tool start.
            await eventStore.appendEvent({
              ...scope,
              type: 'node.tool.completed',
              payload: {
                invocationId,
                partId,
                callId: ev.callId,
                summary: ev.summary,
                failed: ev.failed ?? false,
              },
            });
          } else if (ev.type === 'artifact') {
            const partId = newPart();
            // Native 二进制产物已落库 NativeArtifactService，沿用其 ID 以便 Run 产物下载返回真实字节
            const artId =
              ev.artifact.artifactId ??
              crypto.createHash('sha256').update(partId).digest('hex');
            const dto: ArtifactRefDto = {
              artifactId: artId,
              invocationId,
              runId: params.runId,
              nodeId: params.nodeId,
              attempt: params.attempt,
              name: ev.artifact.name,
              mimeType: ev.artifact.mimeType,
              sizeBytes: Buffer.byteLength(ev.artifact.content, 'utf8'),
              version: ev.artifact.version ?? params.attempt,
              previewText: truncatePreviewText(ev.artifact.content),
            };
            await eventStore.appendEvent({
              ...scope,
              eventId: partId,
              type: 'artifact.created',
              artifactWrite: {
                id: artId,
                runId: params.runId,
                nodeId: params.nodeId,
                attempt: params.attempt,
                name: dto.name,
                mimeType: dto.mimeType,
                sizeBytes: dto.sizeBytes,
                version: dto.version,
                contentText: ev.artifact.content,
              },
              payload: { invocationId, partId, artifact: dto },
            });
            params.createdArtifacts.push(dto);
          }
        },
      );
      await deltaBatcher.flush();
      if (await isRunCancellingOrCancelled(params.runId))
        throw new AgentInvocationCancelledError('Run cancelled');
      await emit('invocation.completed', {
        invocationId,
        output: result.output,
        taskId: result.taskId,
        contextId: result.contextId,
        durationMs: Date.now() - started,
      });
      return result;
    } catch (err) {
      await deltaBatcher.flush().catch(() => undefined);
      await emit(
        err instanceof AgentInvocationCancelledError ? 'invocation.cancelled' : 'invocation.failed',
        { invocationId, error: err instanceof Error ? err.message : String(err) },
      );
      throw err;
    }
  });
}

async function executeAgentNodeStep(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'agent' }>;
  attempt: number;
  branchKey?: string;
  identity?: InvocationIdentity;
  ctx: RuntimeVariableContext;
}): Promise<StepNodeResult> {
  const { db, eventStore, sessionManager } = getRuntimeBridge();
  const { runId, node, attempt, branchKey, ctx } = params;
  const startedAt = Date.now();
  const nodeExecId = occurrenceId(runId, node.id, attempt);
  const agentId = node.config.agentRef.workbenchAgentId;
  const identity =
    params.identity ??
    invocationIdentity({
      runId,
      nodeId: node.id,
      attempt,
      agentId,
      name: node.label,
      role: 'agent',
    });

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
          // 会话附件以 contentBase64/attachmentId 标记，按内联载荷写入工作区而非查询 Native Artifact
          const hasInlineContent =
            typeof rec.contentBase64 === 'string' || typeof rec.attachmentId === 'string';
          inputArtifacts.push({
            ...(!hasInlineContent && typeof rec.id === 'string' ? { artifactId: rec.id } : {}),
            ...(typeof rec.contentBase64 === 'string'
              ? { contentBase64: rec.contentBase64 }
              : {}),
            name: String(rec.name ?? 'artifact.md'),
            mimeType: String(rec.mimeType ?? 'text/markdown'),
            content: String(rec.content ?? rec.previewText ?? ''),
            version: typeof rec.version === 'number' ? rec.version : 1,
          });
        }
      }
    }
  }

  await db
    .insert(nodeExecutions)
    .values({
      id: nodeExecId,
      runId,
      nodeId: node.id,
      attempt,
      status: 'running',
      sessionCode,
      inputJson: { instruction, inputs: resolvedInputs },
    })
    .onConflictDoNothing();

  await eventStore.appendEvent({
    runId,
    nodeId: node.id,
    attempt,
    branchKey,
    type: 'node.started',
    eventId: `${nodeExecId}:started`,
    payload: {
      invocationScoped: true,
      sessionCode,
      input: { instruction, inputs: resolvedInputs },
    },
  });

  const idempotencyKey = `${runId}:${node.id}:${attempt}`;
  await db
    .insert(nodeAttempts)
    .values({
      id: `${nodeExecId}:tech:1`,
      nodeExecutionId: nodeExecId,
      techAttempt: 1,
      status: 'running',
      idempotencyKey,
    })
    .onConflictDoNothing();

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
      identity,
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

    await db
      .update(nodeAttempts)
      .set({ status: 'succeeded' })
      .where(eq(nodeAttempts.nodeExecutionId, nodeExecId));
    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      branchKey,
      eventId: `${nodeExecId}:completed`,
      type: 'node.completed',
      payload: {
        output: result.output,
        durationMs,
        ...(result.usage ? { usage: result.usage } : {}),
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

    await db
      .update(nodeAttempts)
      .set({ status: 'failed', error: message })
      .where(eq(nodeAttempts.nodeExecutionId, nodeExecId));
    await eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      branchKey,
      eventId: `${nodeExecId}:failed`,
      type: 'node.failed',
      payload: { error: message },
    });
    throw err;
  }
}

// Supervisor orchestration runs in the DBOS workflow, NOT inside one large
// step. Each decision and member invocation owns a stable checkpoint.
async function executeSupervisorNode(params: {
  runId: string;
  node: Extract<WorkflowNode, { type: 'supervisor' }>;
  attempt: number;
  ctx: RuntimeVariableContext;
}): Promise<StepNodeResult> {
  const { db, eventStore, sessionManager } = getRuntimeBridge();
  const { runId, node, attempt, ctx } = params;
  const nodeExecId = occurrenceId(runId, node.id, attempt);
  const supervisorAgentId = node.config.supervisorAgentRef.workbenchAgentId;
  const policy = {
    mode: 'reuse_within_run',
    concurrencyMode: 'queue',
    isolationBoundary: 'run',
  } as const;
  const goal =
    node.config.goalTemplate.kind === 'template'
      ? renderInstructionTemplate(node.config.goalTemplate, ctx)
      : String(resolveBinding(node.config.goalTemplate, ctx) ?? '');
  const baseIdempotencyKey = `${runId}:${node.id}:${attempt}`;
  const sessionCode = await DBOS.runStep(
    async () => {
      const session = await sessionManager.resolveSessionCode({
        runId,
        nodeId: node.id,
        attempt,
        agentId: supervisorAgentId,
        policy,
      });
      await db
        .insert(nodeExecutions)
        .values({
          id: nodeExecId,
          runId,
          nodeId: node.id,
          attempt,
          status: 'running',
          sessionCode: session,
          inputJson: { goal, supervisorAgentId },
        })
        .onConflictDoNothing();
      await db
        .insert(nodeAttempts)
        .values({
          id: `${nodeExecId}:tech:1`,
          nodeExecutionId: nodeExecId,
          techAttempt: 1,
          status: 'running',
          idempotencyKey: baseIdempotencyKey,
        })
        .onConflictDoNothing();
      await eventStore.appendEvent({
        runId,
        nodeId: node.id,
        attempt,
        eventId: `${nodeExecId}:started`,
        type: 'node.started',
        payload: { invocationScoped: true, sessionCode: session, input: { goal } },
      });
      return session;
    },
    { name: `supervisor-enter-${node.id}-${attempt}` },
  );

  const createdArtifacts: ArtifactRefDto[] = [];
  const counts = new Map<string, number>();
  const delegations: Array<{
    turn: number;
    memberAgentId: string;
    instruction: string;
    output: Record<string, unknown>;
  }> = [];
  const emitGroup = (
    type: 'group.started' | 'group.completed' | 'group.failed',
    groupId: string,
    payload: Record<string, unknown>,
  ) =>
    eventStore.appendEvent({
      runId,
      nodeId: node.id,
      attempt,
      type,
      eventId: `${groupId}:${type}`,
      payload,
    });
  try {
    let finalOutput: Record<string, unknown> | undefined;
    for (let turn = 1; turn <= node.config.maxTurns; turn++) {
      const supervisor = invocationIdentity({
        runId,
        nodeId: node.id,
        attempt,
        agentId: supervisorAgentId,
        name: node.config.supervisorAgentRef.displayName ?? node.label,
        role: 'supervisor',
        suffix: `supervisor:${turn}`,
        supervisorTurn: turn,
      });
      const decisionResult = await DBOS.runStep(
        async () => {
          const arts: ArtifactRefDto[] = [];
          const result = await invokeAgentWithPersistence({
            runId,
            nodeId: node.id,
            attempt,
            agentId: supervisorAgentId,
            sessionCode,
            idempotencyKey: `${baseIdempotencyKey}:sup:${turn}`,
            identity: supervisor,
            instruction: [
              goal,
              `可用成员: ${node.config.memberAgents.map((m) => `${m.agentRef.workbenchAgentId} (${m.roleDesc})`).join('; ')}`,
              '请返回结构化决策：{"action":"delegate","mode":"serial|parallel","tasks":[{"agentId":"...","instruction":"..."}]}，或 {"action":"finish","output":{...}}。',
              `最终业务字段: ${JSON.stringify(node.config.outputSchema)}`,
              `已完成委派: ${JSON.stringify(delegations)}`,
            ].join('\n'),
            inputs: { goal, turn, delegations, members: node.config.memberAgents },
            artifacts: [],
            outputSchema: [],
            timeoutMs: node.config.executionPolicy.timeoutMs,
            createdArtifacts: arts,
          });
          return { output: result.output, artifacts: arts };
        },
        { name: `supervisor-decision-${node.id}-${attempt}-${turn}` },
      );
      createdArtifacts.push(...decisionResult.artifacts);
      const decision = parseSupervisorDecision(decisionResult.output, goal);
      if (decision.action === 'finish') {
        finalOutput = { ...decision.output, delegations };
        const schema = {
          type: 'object',
          properties: Object.fromEntries(
            node.config.outputSchema.map((d) => [
              d.key,
              { type: d.type === 'file_ref' || d.type === 'artifact_ref' ? 'string' : d.type },
            ]),
          ),
          required: node.config.outputSchema.filter((d) => d.required).map((d) => d.key),
        };
        const validate = new Ajv({ strict: false }).compile(schema);
        if (!validate(finalOutput))
          throw new Error('Supervisor final output failed schema validation');
        break;
      }
      if (turn === node.config.maxTurns)
        throw new Error('Supervisor turn budget exhausted before final decision');
      // Keep concurrent session locks below the default PG pool capacity.
      if (decision.mode === 'parallel' && decision.tasks.length > 4)
        throw new Error('Supervisor parallel limit is 4');
      const groupId = `${supervisor.invocationId}:delegation`;
      const members = decision.tasks.map((task, ordinal) => {
        const member = node.config.memberAgents.find(
          (m) => m.agentRef.workbenchAgentId === task.agentId,
        );
        if (!member)
          throw new Error(`Supervisor delegated to an unconfigured member: ${task.agentId}`);
        const used = (counts.get(task.agentId) ?? 0) + 1;
        if (used > (member.maxCalls ?? 20))
          throw new Error(`Supervisor member call budget exceeded: ${task.agentId}`);
        counts.set(task.agentId, used);
        return invocationIdentity({
          runId,
          nodeId: node.id,
          attempt,
          agentId: task.agentId,
          name: member.roleDesc,
          role: 'member',
          suffix: `member:${turn}:${ordinal}`,
          ordinal,
          supervisorTurn: turn,
          groupId,
          parentInvocationId: supervisor.invocationId,
        });
      });
      const plan: CollaborationPlan = {
        groupId,
        mode: decision.mode,
        parentInvocationId: supervisor.invocationId,
        members,
      };
      await DBOS.runStep(() => emitGroup('group.started', groupId, { ...plan }), {
        name: `supervisor-plan-${node.id}-${attempt}-${turn}`,
      });
      // Reserve all step identities before scheduling; all-settled failure policy
      // waits for already-dispatched siblings rather than incorrectly claiming success.
      const reservations = members.map(() => DBOS.reserveStep());
      const invokeMember = (identity: InvocationIdentity, ordinal: number) =>
        reservations[ordinal]!.run(
          async () => {
            const task = decision.tasks[ordinal]!;
            // Unique sessions within a parallel group, even when agentId repeats.
            const memberSession = await sessionManager.resolveSessionCode({
              runId,
              nodeId:
                decision.mode === 'parallel' ? identity.invocationId : `${node.id}:${task.agentId}`,
              attempt,
              agentId: task.agentId,
              policy,
            });
            const arts: ArtifactRefDto[] = [];
            const result = await invokeAgentWithPersistence({
              runId,
              nodeId: node.id,
              attempt,
              agentId: task.agentId,
              sessionCode: memberSession,
              identity,
              idempotencyKey: `${baseIdempotencyKey}:mem:${turn}:${ordinal}`,
              instruction: task.instruction,
              inputs: { goal, supervisorTurn: turn, delegationInstruction: task.instruction },
              artifacts: [],
              outputSchema: [],
              timeoutMs: node.config.executionPolicy.timeoutMs,
              createdArtifacts: arts,
            });
            return { output: result.output, artifacts: arts };
          },
          { name: `supervisor-member-${node.id}-${attempt}-${turn}-${ordinal}` },
        );
      try {
        const results: Array<{ output: Record<string, unknown>; artifacts: ArtifactRefDto[] }> = [];
        if (decision.mode === 'parallel') {
          const settled = await Promise.allSettled(members.map(invokeMember));
          const failure = settled.find((r) => r.status === 'rejected');
          if (failure?.status === 'rejected') throw failure.reason;
          for (const result of settled)
            if (result.status === 'fulfilled') results.push(result.value);
        } else {
          for (const [ordinal, member] of members.entries())
            results.push(await invokeMember(member, ordinal));
        }
        for (const [ordinal, result] of results.entries()) {
          const task = decision.tasks[ordinal]!;
          createdArtifacts.push(...result.artifacts);
          delegations.push({
            turn,
            memberAgentId: task.agentId,
            instruction: task.instruction,
            output: result.output,
          });
        }
        await DBOS.runStep(() => emitGroup('group.completed', groupId, { groupId }), {
          name: `supervisor-join-${node.id}-${attempt}-${turn}`,
        });
      } catch (err) {
        await DBOS.runStep(
          () => emitGroup('group.failed', groupId, { groupId, error: String(err) }),
          { name: `supervisor-group-failed-${node.id}-${attempt}-${turn}` },
        );
        throw err;
      }
    }
    if (!finalOutput) throw new Error('Supervisor did not finish');
    const output = finalOutput;
    await DBOS.runStep(
      async () => {
        await db
          .update(nodeExecutions)
          .set({ status: 'succeeded', outputJson: output, finishedAt: new Date() })
          .where(eq(nodeExecutions.id, nodeExecId));
        await db
          .update(nodeAttempts)
          .set({ status: 'succeeded' })
          .where(eq(nodeAttempts.nodeExecutionId, nodeExecId));
        await eventStore.appendEvent({
          runId,
          nodeId: node.id,
          attempt,
          eventId: `${nodeExecId}:completed`,
          type: 'node.completed',
          payload: { output },
        });
      },
      { name: `supervisor-complete-${node.id}-${attempt}` },
    );
    return { output, artifacts: createdArtifacts };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await DBOS.runStep(
      async () => {
        await db
          .update(nodeExecutions)
          .set({ status: 'failed', error, finishedAt: new Date() })
          .where(eq(nodeExecutions.id, nodeExecId));
        await db
          .update(nodeAttempts)
          .set({ status: 'failed', error })
          .where(eq(nodeAttempts.nodeExecutionId, nodeExecId));
        await eventStore.appendEvent({
          runId,
          nodeId: node.id,
          attempt,
          eventId: `${nodeExecId}:failed`,
          type: 'node.failed',
          payload: { error },
        });
      },
      { name: `supervisor-failed-${node.id}-${attempt}` },
    );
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

  await db.update(workflowRuns).set({ status: 'waiting_human' }).where(eq(workflowRuns.id, runId));

  await eventStore.appendEvent({
    runId,
    nodeId: node.id,
    attempt,
    type: 'human.waiting',
    payload: {
      taskId,
      nodeLabel: node.label,
      prompt,
      formSchema: node.config.formSchema,
      context: resolvedContext,
    },
  });

  await notifyConversationWakeupStep({
    runId,
    eventType: 'human_task.created',
    wakeupKey: `conv-wakeup:${runId}:human:${taskId}`,
    humanTaskId: taskId,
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
  await db.update(workflowRuns).set({ status: 'running' }).where(eq(workflowRuns.id, params.runId));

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
          notInArray(workflowRuns.status, ['cancelling', 'cancelled', 'cancel_failed']),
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
          notInArray(workflowRuns.status, ['cancelling', 'cancelled', 'cancel_failed']),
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
          notInArray(workflowRuns.status, ['cancelling', 'cancelled', 'cancel_failed']),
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
        const res = await DBOS.runStep(() => executeAgentNodeStep({ runId, node, attempt, ctx }), {
          name: `agent-${node.id}-${attempt}`,
        });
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
        if (branchEdges.length > 4 || branchEdges.length === 0)
          throw new Error('Parallel group requires 1–4 branches');
        const groupId = `${occurrenceId(runId, node.id, attempt)}:parallel`;
        const branchPlans = branchEdges.map((edge) => {
          const targetNode = nodeMap.get(edge.target);
          if (targetNode?.type !== 'agent')
            throw new Error(`Parallel branch requires an Agent: ${edge.target}`);
          const targetAttempt = (attemptCounts.get(targetNode.id) ?? 0) + 1;
          attemptCounts.set(targetNode.id, targetAttempt);
          const identity = invocationIdentity({
            runId,
            nodeId: targetNode.id,
            attempt: targetAttempt,
            agentId: targetNode.config.agentRef.workbenchAgentId,
            name: targetNode.label,
            role: 'agent',
            groupId,
          });
          return { edge, targetNode, targetAttempt, identity };
        });
        await DBOS.runStep(
          () =>
            getRuntimeBridge().eventStore.appendEvent({
              runId,
              nodeId: node.id,
              attempt,
              eventId: `${groupId}:started`,
              type: 'group.started',
              payload: { groupId, mode: 'parallel', members: branchPlans.map((p) => p.identity) },
            }),
          { name: `parallel-plan-${node.id}-${attempt}` },
        );
        const reservations = branchPlans.map(() => ({
          edgeRes: DBOS.reserveStep(),
          execRes: DBOS.reserveStep(),
        }));
        const settled = await Promise.allSettled(
          branchPlans.map(async ({ edge, targetNode, targetAttempt, identity }, i) => {
            const { edgeRes, execRes } = reservations[i]!;
            await edgeRes.run(
              () =>
                emitLifecycleEventStep({
                  runId,
                  type: 'edge.traversed',
                  payload: { edgeId: edge.id, groupId },
                }),
              { name: `parallel-edge-${edge.id}-${attempt}` },
            );
            const result = await execRes.run(
              () =>
                executeAgentNodeStep({
                  runId,
                  node: targetNode,
                  attempt: targetAttempt,
                  branchKey: edge.sourcePort ?? targetNode.id,
                  ctx,
                  identity,
                }),
              { name: `parallel-agent-${targetNode.id}-${targetAttempt}` },
            );
            return { nodeId: targetNode.id, result };
          }),
        );
        const failure = settled.find((r) => r.status === 'rejected');
        await DBOS.runStep(
          () =>
            getRuntimeBridge().eventStore.appendEvent({
              runId,
              nodeId: node.id,
              attempt,
              eventId: `${groupId}:finished`,
              type: failure ? 'group.failed' : 'group.completed',
              payload: { groupId, ...(failure ? { error: String(failure.reason) } : {}) },
            }),
          { name: `parallel-group-finished-${node.id}-${attempt}` },
        );
        if (failure) throw failure.reason;
        const branchResults = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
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
                  payload: { edgeId: nextEdge.id, groupId },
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
          if (!evalRes.ok) {
            throw new Error(
              `Condition node ${node.id} branch "${branch.id}" evaluation failed: ${evalRes.error ?? '未知错误'}`,
            );
          }
          if (evalRes.matched) {
            chosenPort = branch.id;
            break;
          }
        }

        const outEdge = (outEdgesMap.get(node.id) ?? []).find((e) => e.sourcePort === chosenPort);
        if (!outEdge) {
          throw new Error(
            `Condition node ${node.id} matched port "${chosenPort}" with no outgoing edge`,
          );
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
        const task = await DBOS.runStep(() => createHumanTaskStep({ runId, node, attempt, ctx }), {
          name: `human-create-${node.id}-${attempt}`,
        });

        const humanResponse = await DBOS.recv<Record<string, unknown>>(task.resumeTopic, {
          timeoutSeconds: node.config.timeoutSeconds,
        });

        if (!humanResponse) {
          throw new Error(
            `Human task ${task.taskId} timed out after ${node.config.timeoutSeconds}s`,
          );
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

        await DBOS.runStep(
          () =>
            notifyConversationWakeupStep({
              runId,
              eventType: 'workflow.completed',
              wakeupKey: `conv-wakeup:${runId}:completed`,
            }),
          { name: `conversation-wakeup-completed` },
        );

        return finalOutput;
      }

      if (node.type === 'supervisor') {
        const res = await executeSupervisorNode({ runId, node, attempt, ctx });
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
    // A remote agent may independently cancel its own task. Only a locally
    // requested workflow cancellation may return without a workflow failure.
    const isCancelled = await DBOS.runStep(() => isRunCancellingOrCancelled(runId), {
      name: 'check-cancel-on-error',
    }).catch(() => false);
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
    await DBOS.runStep(
      () =>
        notifyConversationWakeupStep({
          runId,
          eventType: 'workflow.failed',
          wakeupKey: `conv-wakeup:${runId}:failed`,
        }),
      { name: `conversation-wakeup-failed` },
    );
    throw err;
  }
}

export const executeStudioWorkflow = DBOS.registerWorkflow(runInterpreterImpl, {
  name: 'executeStudioWorkflow',
});
