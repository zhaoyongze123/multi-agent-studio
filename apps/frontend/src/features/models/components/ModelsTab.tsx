import { useMemo, useState } from 'react';
import { Brain, CheckCircle2, Cpu, Eye, Search, Trash2, Wrench } from 'lucide-react';
import type { ModelDefinitionDto } from '@studio/contracts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { filterModels } from '../adapters';

interface ModelsTabProps {
  mode: 'sandbox' | 'workbench';
  models: ModelDefinitionDto[];
  onToggleEnabled: (model: ModelDefinitionDto) => void;
  onEdit: (model: ModelDefinitionDto) => void;
  onDelete: (model: ModelDefinitionDto) => void;
}

/** 模型列表标签页：支持按名称/ID/供应商过滤，并展示能力标签与启停、配置、删除操作 */
export function ModelsTab({ mode, models, onToggleEnabled, onEdit, onDelete }: ModelsTabProps) {
  const [modelSearch, setModelSearch] = useState('');
  const filteredModels = useMemo(() => filterModels(models, modelSearch), [models, modelSearch]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--muted-foreground)]" />
          <Input
            value={modelSearch}
            onChange={(e) => setModelSearch(e.target.value)}
            placeholder="搜索模型名称或 ID..."
            data-testid="models-search-input"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        {filteredModels.map((m) => (
          <Card key={m.id} data-testid={`model-row-${m.id}`} className="p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Cpu className="h-4 w-4 text-[var(--primary)]" />
                  <span className="text-sm font-medium">{m.name}</span>
                  <span className="font-mono text-xs text-[var(--muted-foreground)]">{m.id}</span>
                  {m.isDefault && <Badge variant="secondary">默认</Badge>}
                  {m.discovered && <Badge variant="outline">官方发现</Badge>}
                  {!m.configured && (
                    <Badge variant="outline" className="text-[var(--muted-foreground)]">
                      未配置密钥
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                  <span>{m.providerName}</span>
                  <span>·</span>
                  <span>上下文 {m.contextWindow.toLocaleString('zh-CN')}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    {m.capabilities.vision && (
                      <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                        <Eye className="h-2.5 w-2.5" />
                        视觉
                      </Badge>
                    )}
                    {m.capabilities.tools && (
                      <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                        <Wrench className="h-2.5 w-2.5" />
                        工具
                      </Badge>
                    )}
                    {m.capabilities.reasoning && (
                      <Badge variant="secondary" className="h-5 gap-0.5 px-1.5 text-[10px]">
                        <Brain className="h-2.5 w-2.5" />
                        推理
                      </Badge>
                    )}
                  </span>
                </div>
              </div>

              {mode === 'sandbox' && (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={m.enabled ? 'default' : 'outline'}
                    onClick={() => onToggleEnabled(m)}
                    className="h-7 px-2.5 text-xs"
                  >
                    <CheckCircle2 className="mr-1 h-3 w-3" />
                    {m.enabled ? '已启用' : '已禁用'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onEdit(m)}
                    className="h-7 px-2 text-xs"
                  >
                    配置能力
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDelete(m)}
                    className="h-7 w-7 p-0 text-[var(--destructive)]"
                    aria-label="删除模型"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
