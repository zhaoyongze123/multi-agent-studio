import { CheckCircle2, Star } from 'lucide-react';
import type { ModelDefinitionDto } from '@studio/contracts';
import { EmptyState } from '@/components/composite/EmptyState';
import { StatusBadge } from '@/components/composite/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface DefaultModelsTabProps {
  models: ModelDefinitionDto[];
  settingDefaultId: string | null;
  onSetDefault: (model: ModelDefinitionDto) => void;
}

/** 默认模型标签页：展示当前默认模型与可用候选，支持一键切换默认模型 */
export function DefaultModelsTab({ models, settingDefaultId, onSetDefault }: DefaultModelsTabProps) {
  const current = models.find((m) => m.isDefault);
  const candidates = models.filter((m) => m.enabled && m.configured);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Star className="h-4 w-4 text-[var(--primary)]" />
            当前默认模型
          </CardTitle>
        </CardHeader>
        <CardContent>
          {current ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{current.name}</span>
                  <Badge variant="primary">默认</Badge>
                  {!current.enabled && <Badge variant="warning">已停用</Badge>}
                  {!current.configured && <Badge variant="warning">凭证未配置</Badge>}
                </div>
                <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                  {current.providerName} · <span className="font-mono">{current.modelId}</span> ·
                  上下文 {current.contextWindow}
                </div>
              </div>
              <StatusBadge
                status={current.enabled && current.configured ? 'connected' : 'pending'}
                label={current.enabled && current.configured ? '运行时就绪' : '暂不可用于运行时'}
              />
            </div>
          ) : (
            <EmptyState
              title="尚未设置默认模型"
              description="当 Agent 未绑定具体模型或对话未指定模型时，将使用默认模型执行。"
              className="border-0 py-6"
            />
          )}
        </CardContent>
      </Card>

      <div className="space-y-2">
        <div className="text-xs font-medium text-[var(--muted-foreground)]">
          可切换的模型（仅展示已启用且凭证已配置的模型）
        </div>
        {candidates.length === 0 ? (
          <EmptyState
            title="暂无可切换模型"
            description="请先启用供应商、配置 API Key，并启用至少一个模型。"
          />
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--card)]">
            {candidates.map((model) => (
              <li
                key={model.id}
                data-testid={`default-model-row-${model.id}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{model.name}</span>
                    {model.isDefault && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--primary)]">
                        <CheckCircle2 className="h-3 w-3" />
                        当前默认
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                    {model.providerName} · <span className="font-mono">{model.modelId}</span>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={model.isDefault ? 'outline' : 'default'}
                  data-testid={`set-default-model-${model.id}`}
                  disabled={model.isDefault || settingDefaultId === model.id}
                  onClick={() => onSetDefault(model)}
                >
                  {model.isDefault ? '当前默认' : settingDefaultId === model.id ? '设置中...' : '设为默认'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
