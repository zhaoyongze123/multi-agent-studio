import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  History,
  Moon,
  Play,
  Save,
  Sun,
  UploadCloud,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import type { ExecutionEvent } from '@studio/contracts';
import type { WorkflowDSL } from '@studio/workflow-dsl';
import { WorkflowCanvas } from './components/graph/WorkflowCanvas.tsx';
import { AgentInspector } from './components/inspector/AgentInspector.tsx';
import { studioApi } from './lib/api.ts';
import { useRuntimeStore } from './stores/runtime-store.ts';

type ActiveTab = 'studio' | 'live' | 'replay' | 'agents';

export function App() {
  const queryClient = useQueryClient();
  const [dark, setDark] = useState(false);
  const [tab, setTab] = useState<ActiveTab>('studio');
  const [draftDsl, setDraftDsl] = useState<WorkflowDSL | null>(null);
  const [batchIdInput, setBatchIdInput] = useState('BATCH-2026-001');
  const [businessRuleInput] = useState('差异率 <= 2% 且无未核销异常行');
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const {
    setMode,
    setSnapshot,
    applyLiveEvent,
    loadReplay,
    seekReplay,
    snapshot,
    replayEvents,
    replayCursor,
  } = useRuntimeStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: studioApi.listWorkflows,
  });

  const agentsQuery = useQuery({
    queryKey: ['agents'],
    queryFn: studioApi.listAgents,
  });

  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: studioApi.listRuns,
    refetchInterval: tab === 'live' ? 2000 : false,
  });

  const humanTasksQuery = useQuery({
    queryKey: ['human-tasks'],
    queryFn: studioApi.listHumanTasks,
    refetchInterval: tab === 'live' ? 1500 : false,
  });

  const activeWorkflow =
    workflowsQuery.data?.workflows.find((w) => w.id === 'wf_outbound_calc_maintenance') ??
    workflowsQuery.data?.workflows[0];

  useEffect(() => {
    if (activeWorkflow && !draftDsl) {
      setDraftDsl(activeWorkflow.draftDsl);
    }
  }, [activeWorkflow, draftDsl]);

  // Connect real SSE stream when activeRunId changes in Live mode
  useEffect(() => {
    if (tab !== 'live' || !activeRunId) return;
    let source: EventSource | null = null;
    let cancelled = false;

    (async () => {
      const snapRes = await studioApi.getRunSnapshot(activeRunId);
      if (cancelled) return;
      setSnapshot(snapRes.snapshot);

      const afterSeq = snapRes.snapshot?.appliedSeq ?? 0;
      source = new EventSource(`/api/runs/${activeRunId}/events?afterSeq=${afterSeq}`);
      source.onmessage = (msg) => {
        try {
          const ev = JSON.parse(msg.data) as ExecutionEvent;
          applyLiveEvent(ev);
          if (ev.type === 'human.waiting' || ev.type === 'workflow.completed' || ev.type === 'workflow.failed') {
            queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
            queryClient.invalidateQueries({ queryKey: ['runs'] });
          }
        } catch {
          // ignore heartbeat
        }
      };
    })();

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [tab, activeRunId, applyLiveEvent, queryClient, setSnapshot]);

  const handleStartRun = async () => {
    if (!activeWorkflow) return;
    const res = await studioApi.startRun(activeWorkflow.id, {
      batchId: batchIdInput,
      businessRule: businessRuleInput,
      applicant: '业务核算专员',
    });
    setActiveRunId(res.runId);
    setMode('live');
    setTab('live');
    setStatusMsg(`已启动执行 ${res.runId}`);
    queryClient.invalidateQueries({ queryKey: ['runs'] });
  };

  const handleOpenReplay = async (runId: string) => {
    const [snapRes, eventsRes] = await Promise.all([
      studioApi.getRunSnapshot(runId),
      studioApi.getRunEvents(runId, 0),
    ]);
    loadReplay(runId, snapRes.run.workflowId, snapRes.run.workflowVersionId, eventsRes.events);
    setTab('replay');
  };

  const currentDsl = draftDsl ?? activeWorkflow?.draftDsl ?? null;
  const approvalOutput = snapshot?.nodes.nd_approval?.attempts[0]?.output as
    | { approvalId?: string }
    | undefined;
  const reworkCount = snapshot?.edges.e5_rework?.traversedCount ?? 0;

  return (
    <div className="flex h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Top Navigation Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <WorkflowIcon className="h-5 w-5 text-[var(--primary)]" />
            <span>Multi-Agent Studio</span>
          </div>
          <nav className="flex items-center gap-1 text-xs font-medium">
            <button
              type="button"
              data-testid="tab-studio"
              onClick={() => {
                setMode('design');
                setTab('studio');
              }}
              className={`rounded-md px-3 py-1.5 ${
                tab === 'studio' ? 'bg-[var(--accent)] text-[var(--primary)]' : 'hover:bg-[var(--muted)]'
              }`}
            >
              流程设计器
            </button>
            <button
              type="button"
              data-testid="tab-live"
              onClick={() => {
                setMode('live');
                setTab('live');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'live' ? 'bg-[var(--accent)] text-[var(--primary)]' : 'hover:bg-[var(--muted)]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              实时执行
            </button>
            <button
              type="button"
              data-testid="tab-replay"
              onClick={() => setTab('replay')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'replay' ? 'bg-[var(--accent)] text-[var(--primary)]' : 'hover:bg-[var(--muted)]'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              历史回放
            </button>
            <button
              type="button"
              data-testid="tab-agents"
              onClick={() => setTab('agents')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${
                tab === 'agents' ? 'bg-[var(--accent)] text-[var(--primary)]' : 'hover:bg-[var(--muted)]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              Agent 资源库
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {statusMsg && (
            <span data-testid="status-msg" className="text-[var(--muted-foreground)]">
              {statusMsg}
            </span>
          )}
          {tab === 'studio' && currentDsl && activeWorkflow && (
            <>
              <button
                type="button"
                data-testid="save-workflow-btn"
                onClick={async () => {
                  await studioApi.saveWorkflow(activeWorkflow.id, currentDsl);
                  setStatusMsg('草稿已保存');
                  queryClient.invalidateQueries({ queryKey: ['workflows'] });
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 hover:bg-[var(--muted)]"
              >
                <Save className="h-3.5 w-3.5" /> 保存
              </button>
              <button
                type="button"
                data-testid="publish-workflow-btn"
                onClick={async () => {
                  const res = await studioApi.publishWorkflow(activeWorkflow.id);
                  setStatusMsg(`已发布版本 v${res.versionNumber}`);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1.5 hover:bg-[var(--muted)]"
              >
                <UploadCloud className="h-3.5 w-3.5" /> 发布
              </button>
            </>
          )}

          <select
            data-testid="batch-select"
            value={batchIdInput}
            onChange={(e) => setBatchIdInput(e.target.value)}
            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs"
          >
            <option value="BATCH-2026-001">BATCH-2026-001 (返工后通过并审批)</option>
            <option value="BATCH-MAX-LOOP">BATCH-MAX-LOOP (超限暂停人工处理)</option>
          </select>

          <button
            type="button"
            data-testid="start-run-btn"
            onClick={handleStartRun}
            className="inline-flex items-center gap-1 rounded-md bg-[var(--primary)] px-3 py-1.5 font-medium text-[var(--primary-foreground)] hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" /> 启动执行
          </button>

          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className="rounded-md border border-[var(--border)] p-1.5 hover:bg-[var(--muted)]"
            aria-label="切换主题"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex flex-1 overflow-hidden">
        {tab === 'agents' ? (
          <div className="flex-1 overflow-auto p-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {(agentsQuery.data?.agents ?? []).map((ag) => (
                <div
                  key={ag.agentId}
                  data-testid={`agent-card-${ag.agentId}`}
                  className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{ag.name}</span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                      {ag.source}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--muted-foreground)]">{ag.description}</p>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {(ag.capabilities ?? []).map((c) => (
                      <span
                        key={c}
                        className="rounded bg-[var(--muted)] px-2 py-0.5 text-[11px]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {(tab === 'live' || tab === 'replay') && (
              <aside className="w-64 shrink-0 overflow-y-auto border-r border-[var(--border)] bg-[var(--card)] p-3 text-xs">
                <div className="mb-2 font-semibold text-[var(--muted-foreground)]">执行记录</div>
                <div className="space-y-1.5">
                  {(runsQuery.data?.runs ?? []).map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      data-testid={`run-item-${run.id}`}
                      onClick={() =>
                        tab === 'replay' ? handleOpenReplay(run.id) : setActiveRunId(run.id)
                      }
                      className={`w-full rounded-lg border px-2.5 py-2 text-left transition ${
                        (tab === 'live' ? activeRunId : snapshot?.runId) === run.id
                          ? 'border-[var(--primary)] bg-[var(--accent)]'
                          : 'border-[var(--border)] hover:bg-[var(--muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span>{run.id}</span>
                        <span>{run.status}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-[var(--muted-foreground)]">
                        事件 {run.latestSeq} 条
                      </div>
                    </button>
                  ))}
                </div>
              </aside>
            )}

            <div className="relative flex flex-1 flex-col overflow-hidden">
              {(tab === 'live' || tab === 'replay') && snapshot && (
                <div
                  data-testid="run-summary-bar"
                  className="flex items-center gap-6 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2 text-xs"
                >
                  <span>
                    运行状态: <strong data-testid="run-status">{snapshot.status}</strong>
                  </span>
                  <span>事件序号: {snapshot.appliedSeq}</span>
                  <span>返工次数: {reworkCount}</span>
                  {approvalOutput?.approvalId && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      审批单号: <strong>{approvalOutput.approvalId}</strong>
                    </span>
                  )}
                </div>
              )}

              {currentDsl ? (
                <WorkflowCanvas
                  dsl={currentDsl}
                  onDslChange={(next) => setDraftDsl(next)}
                />
              ) : (
                <div className="flex flex-1 items-center justify-center text-sm text-[var(--muted-foreground)]">
                  正在加载工作流定义...
                </div>
              )}

              {tab === 'replay' && replayEvents.length > 0 && (
                <div className="flex items-center gap-4 border-t border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-xs">
                  <span data-testid="replay-cursor-label" className="font-medium">
                    时间轴回放: {replayCursor} / {replayEvents.length}
                  </span>
                  <input
                    data-testid="replay-slider"
                    type="range"
                    min={0}
                    max={replayEvents.length}
                    value={replayCursor}
                    onChange={(e) => seekReplay(Number(e.target.value))}
                    className="flex-1"
                  />
                </div>
              )}
            </div>

            {currentDsl && (
              <AgentInspector
                dsl={currentDsl}
                pendingHumanTasks={humanTasksQuery.data?.tasks ?? []}
                onUpdateNodeLabel={(nodeId, label) => {
                  setDraftDsl((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, label } : n)),
                    };
                  });
                }}
                onUpdateNodeInstruction={(nodeId, templateText) => {
                  setDraftDsl((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      nodes: prev.nodes.map((n) =>
                        n.id === nodeId && n.type === 'agent'
                          ? {
                              ...n,
                              config: {
                                ...n.config,
                                instructionTemplate: {
                                  ...n.config.instructionTemplate,
                                  kind: 'template',
                                  template: templateText,
                                  refs:
                                    n.config.instructionTemplate.kind === 'template'
                                      ? n.config.instructionTemplate.refs
                                      : [],
                                },
                              },
                            }
                          : n,
                      ),
                    };
                  });
                }}
                onResolveHumanTask={async (taskId, decision, comment) => {
                  await studioApi.resolveHumanTask(taskId, { decision, comment });
                  queryClient.invalidateQueries({ queryKey: ['human-tasks'] });
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
