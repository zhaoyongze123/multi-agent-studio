import { Plug, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { useSandboxAgents } from './SandboxAgentsProvider';

/** 工具授权 Tab：绑定 Connectors 并按 Connector 细粒度授权工具 */
export function AgentToolsTab() {
  const { connectors, values, toggleConnector, toggleTool, availableToolsForSelectedConnectors } =
    useSandboxAgents();

  return (
    <>
      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 font-medium">
          <Plug className="h-3.5 w-3.5 text-[var(--primary)]" />
          绑定 Connectors
        </span>
        <div className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
          {connectors.map((c) => {
            const disabled = c.status !== 'connected';
            return (
              <label
                key={c.id}
                className={cn(
                  'flex items-center justify-between gap-2 rounded px-1.5 py-1',
                  disabled ? 'opacity-60' : 'cursor-pointer hover:bg-[var(--muted)]/40',
                )}
              >
                <span className="flex items-center gap-2">
                  <Checkbox
                    data-testid={`sandbox-agent-connector-${c.id}`}
                    checked={values.connectorIds.includes(c.id)}
                    disabled={disabled}
                    onCheckedChange={() => toggleConnector(c.id)}
                  />
                  <span className="font-medium">{c.name}</span>
                  <span className="font-mono text-[10px] text-[var(--muted-foreground)]">
                    ({c.tools.length} Tools)
                  </span>
                </span>
                {disabled && <Badge variant="warning">未连接</Badge>}
              </label>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 font-medium">
          <Wrench className="h-3.5 w-3.5 text-[var(--primary)]" />
          细粒度工具授权（仅限已选 Connector 提供的工具）
        </span>
        <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--muted)]/20 p-2.5">
          {availableToolsForSelectedConnectors.length === 0 ? (
            <div className="text-[var(--muted-foreground)]">
              请先勾选上方 Connector 以发现可授权的业务工具。
            </div>
          ) : (
            availableToolsForSelectedConnectors.map((tool) => (
              <label
                key={tool.name}
                className="flex cursor-pointer items-start justify-between gap-2 rounded px-1.5 py-1 hover:bg-[var(--muted)]/40"
              >
                <span className="flex items-start gap-2">
                  <Checkbox
                    data-testid={`sandbox-agent-tool-${tool.name}`}
                    checked={values.allowedToolNames.includes(tool.name)}
                    onCheckedChange={() => toggleTool(tool.name)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-mono font-medium text-[var(--foreground)]">
                      {tool.name}
                    </span>
                    <div className="text-[11px] text-[var(--muted-foreground)]">
                      {tool.description}
                    </div>
                  </span>
                </span>
                <Badge
                  variant={tool.sideEffectLevel !== 'read' ? 'warning' : 'success'}
                  className="shrink-0"
                >
                  {tool.sideEffectLevel === 'approval'
                    ? '审批写'
                    : tool.sideEffectLevel === 'write'
                      ? '写操作'
                      : '只读'}
                </Badge>
              </label>
            ))
          )}
        </div>
      </div>
    </>
  );
}
