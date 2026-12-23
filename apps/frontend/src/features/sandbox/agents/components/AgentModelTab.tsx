import { StatusBadge } from '@/components/composite/StatusBadge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 模型配置 Tab：复用统一模型注册表（/api/models）并展示模型摘要 */
export function AgentModelTab() {
  const { models, selectedModel, values, setField } = useSandboxAgents();

  return (
    <>
      <div className="space-y-1.5">
        <span className="font-medium">选择模型</span>
        <Select
          value={values.modelConfigId}
          onValueChange={(value) => setField('modelConfigId', value)}
        >
          <SelectTrigger data-testid="sandbox-agent-model-select">
            <SelectValue placeholder="选择模型" />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name} ({m.modelId})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectedModel && (
        <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3.5">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[var(--foreground)]">{selectedModel.name}</span>
            <StatusBadge
              status={selectedModel.configured ? 'connected' : 'pending'}
              label={selectedModel.configured ? '密钥已配置' : '密钥未配置'}
            />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <dt className="text-[var(--muted-foreground)]">模型标识</dt>
              <dd className="font-mono font-medium text-[var(--foreground)]">
                {selectedModel.modelId}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">供应商</dt>
              <dd className="truncate font-medium text-[var(--foreground)]">
                {selectedModel.providerName}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">Temperature</dt>
              <dd className="font-mono font-medium text-[var(--foreground)]">
                {selectedModel.defaultParams?.temperature ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">上下文窗口</dt>
              <dd className="font-mono font-medium text-[var(--foreground)]">
                {selectedModel.contextWindow}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </>
  );
}
