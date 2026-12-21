import { lazy, Suspense } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { WorkflowDSL, WorkflowNode } from '@studio/workflow-dsl';
import type { AgentItem } from '../../lib/api.ts';
import { syncInstructionRefs } from '../../lib/dsl-utils.ts';
import { AgentPicker } from '../composite/AgentPicker.tsx';
import { Button } from '../ui/button.tsx';
import { Input } from '../ui/input.tsx';
import { Skeleton } from '../ui/skeleton.tsx';
import { ExecutionPolicyEditor } from './ExecutionPolicyEditor.tsx';
import { VariablePicker, type AvailableVariable } from './VariablePicker.tsx';
import { VariableSchemaEditor } from './VariableSchemaEditor.tsx';

const InstructionEditor = lazy(() =>
  import('../editor/InstructionEditor.tsx').then((m) => ({ default: m.InstructionEditor })),
);

export type SupervisorNodeConfig = Extract<WorkflowNode, { type: 'supervisor' }>['config'];

export interface SupervisorNodeEditorProps {
  nodeId: string;
  dsl: WorkflowDSL;
  config: SupervisorNodeConfig;
  agents: AgentItem[];
  availableVariables: AvailableVariable[];
  onChange: (next: SupervisorNodeConfig) => void;
}

/**
 * L3 SupervisorNodeEditor: 配置 Supervisor 监督节点的主管 Agent、协作成员列表、目标模板与输出结构。
 */
export function SupervisorNodeEditor({
  nodeId,
  dsl,
  config,
  agents,
  availableVariables,
  onChange,
}: SupervisorNodeEditorProps) {
  const goalText = config.goalTemplate.kind === 'template' ? config.goalTemplate.template : '';

  const handleGoalChange = (text: string) => {
    const refs = syncInstructionRefs(text, dsl, nodeId);
    onChange({
      ...config,
      goalTemplate: { kind: 'template', template: text, refs },
    });
  };

  const handleAddMember = () => {
    const defaultId = agents[0]?.agentId ?? 'member-agent';
    onChange({
      ...config,
      memberAgents: [
        ...config.memberAgents,
        {
          agentRef: { workbenchAgentId: defaultId },
          roleDesc: '负责专项子任务执行',
          maxCalls: 3,
        },
      ],
    });
  };

  return (
    <div className="space-y-4" data-testid="supervisor-node-editor">
      <div>
        <label className="mb-1.5 block font-medium text-[var(--foreground)]">
          主管 Agent (supervisorAgentRef)
        </label>
        <AgentPicker
          agents={agents}
          value={config.supervisorAgentRef.workbenchAgentId}
          onChange={(val) =>
            onChange({
              ...config,
              supervisorAgentRef: { ...config.supervisorAgentRef, workbenchAgentId: val },
            })
          }
          placeholder="选择主管 Agent"
          data-testid="supervisor-agent-select"
        />
      </div>

      <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--background)]/60 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--foreground)]">
            协作成员列表 ({config.memberAgents.length})
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddMember}
            data-testid="supervisor-add-member"
          >
            <Plus className="h-3 w-3" /> 添加成员
          </Button>
        </div>

        {config.memberAgents.length === 0 ? (
          <div className="rounded border border-dashed border-[var(--border)] px-2.5 py-2 text-[11px] text-[var(--muted-foreground)]">
            暂无协作成员，点击右上角添加
          </div>
        ) : (
          <div className="space-y-2">
            {config.memberAgents.map((member, idx) => (
              <div
                key={`${idx}-${member.agentRef.workbenchAgentId}`}
                className="space-y-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] p-2"
              >
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <AgentPicker
                      agents={agents}
                      value={member.agentRef.workbenchAgentId}
                      onChange={(val) =>
                        onChange({
                          ...config,
                          memberAgents: config.memberAgents.map((m, i) =>
                            i === idx ? { ...m, agentRef: { workbenchAgentId: val } } : m,
                          ),
                        })
                      }
                      placeholder="选择成员 Agent"
                    />
                  </div>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={member.maxCalls ?? 3}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        memberAgents: config.memberAgents.map((m, i) =>
                          i === idx
                            ? { ...m, maxCalls: Math.min(20, Math.max(1, Number(e.target.value) || 1)) }
                            : m,
                        ),
                      })
                    }
                    className="h-8 w-16 shrink-0 text-center text-[11px]"
                    title="单次运行最大调用次数"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() =>
                      onChange({
                        ...config,
                        memberAgents: config.memberAgents.filter((_, i) => i !== idx),
                      })
                    }
                    aria-label={`移除成员 ${idx + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-[var(--destructive)]" />
                  </Button>
                </div>
                <Input
                  value={member.roleDesc}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      memberAgents: config.memberAgents.map((m, i) =>
                        i === idx ? { ...m, roleDesc: e.target.value } : m,
                      ),
                    })
                  }
                  placeholder="成员职责描述（供 Supervisor 委派决策）"
                  className="h-7 text-[11px]"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="font-medium">协同目标模板 (goalTemplate)</span>
          <VariablePicker
            variables={availableVariables}
            onSelect={(token) =>
              handleGoalChange(`${goalText}${goalText.endsWith('\n') || !goalText ? '' : ' '}{{${token}}}`)
            }
          />
        </div>
        <Suspense fallback={<Skeleton className="h-24 w-full rounded-md" />}>
          <InstructionEditor
            value={goalText}
            variables={availableVariables}
            onChange={handleGoalChange}
          />
        </Suspense>
      </div>

      <div>
        <label className="mb-1.5 block font-medium text-[var(--foreground)]">
          最大调度轮次 (maxTurns)
        </label>
        <Input
          type="number"
          min={1}
          max={30}
          value={config.maxTurns}
          onChange={(e) =>
            onChange({
              ...config,
              maxTurns: Math.min(30, Math.max(1, Number(e.target.value) || 8)),
            })
          }
          data-testid="supervisor-max-turns"
        />
      </div>

      <VariableSchemaEditor
        title="输出结构定义 (outputSchema)"
        variables={config.outputSchema}
        onChange={(outputSchema) => onChange({ ...config, outputSchema })}
        showRequired={false}
        showDefaultValue={false}
        testIdPrefix="supervisor-output-schema"
      />

      <ExecutionPolicyEditor
        policy={config.executionPolicy}
        onChange={(executionPolicy) => onChange({ ...config, executionPolicy })}
      />
    </div>
  );
}
