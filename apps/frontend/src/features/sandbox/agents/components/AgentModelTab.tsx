import { StatusBadge } from '@/components/composite/StatusBadge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 模型配置 Tab：选择复用 ModelConfig 并展示模型摘要 */
export function AgentModelTab() {
  const { models, selectedModel, values, setField } = useSandboxAgents();

  return (
    <>
      <div className="space-y-1.5">
        <span className="font-medium">复用模型配置（ModelConfig）</span>
        <Select
          value={values.modelConfigId}
          onValueChange={(value) => setField('modelConfigId', value)}
        >
          <SelectTrigger data-testid="sandbox-agent-model-select">
            <SelectValue placeholder="选择模型配置" />
          </SelectTrigger>
          <SelectContent>
            {models.map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.name} ({m.model})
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
              status={selectedModel.apiKeyConfigured ? 'connected' : 'pending'}
              label={selectedModel.apiKeyConfigured ? '密钥已配置' : '密钥未配置'}
            />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <dt className="text-[var(--muted-foreground)]">模型标识</dt>
              <dd className="font-mono font-medium text-[var(--foreground)]">
                {selectedModel.model}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted-foreground)]">Temperature</dt>
              <dd className="font-mono font-medium text-[var(--foreground)]">
                {selectedModel.temperature}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-[var(--muted-foreground)]">Endpoint</dt>
              <dd className="truncate font-mono text-[var(--foreground)]">
                {selectedModel.baseUrl}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </>
  );
}
