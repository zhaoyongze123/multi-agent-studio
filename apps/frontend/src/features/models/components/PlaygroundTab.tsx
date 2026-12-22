import { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { toast } from 'sonner';
import type { ModelDefinitionDto, ModelPlaygroundResponse } from '@studio/contracts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { createDefaultPlaygroundForm, toPlaygroundRequest } from '../adapters';
import { modelsApi } from '../api';
import {
  PLAYGROUND_PROMPT_REQUIRED_ERROR,
  REASONING_EFFORT_OPTIONS,
  type ModelPlaygroundFormValues,
} from '../schema';

interface PlaygroundTabProps {
  models: ModelDefinitionDto[];
}

/** 模型 Playground 标签页：左侧参数表单、右侧延迟/用量指标与响应输出 */
export function PlaygroundTab({ models }: PlaygroundTabProps) {
  const [form, setForm] = useState<ModelPlaygroundFormValues>(createDefaultPlaygroundForm);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ModelPlaygroundResponse | null>(null);

  const selectedModel = useMemo(
    () =>
      models.find((m) => m.id === form.modelId) ??
      models.find((m) => m.enabled) ??
      models[0] ??
      null,
    [models, form.modelId],
  );

  async function handleRunPlayground() {
    if (!selectedModel) return;
    if (!form.prompt.trim()) {
      toast.error(PLAYGROUND_PROMPT_REQUIRED_ERROR);
      return;
    }
    setRunning(true);
    try {
      const res = await modelsApi.runPlayground(toPlaygroundRequest(selectedModel, form));
      setResult(res);
      if (!res.ok && res.error) {
        toast.error(res.error);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '模型调试失败');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3 p-4 lg:col-span-1">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">选择模型</label>
            <Select
              value={selectedModel?.id ?? ''}
              onValueChange={(v) => setForm((prev) => ({ ...prev, modelId: v }))}
            >
              <SelectTrigger data-testid="playground-model-select" className="h-8 text-xs">
                <SelectValue placeholder="选择调试模型" />
              </SelectTrigger>
              <SelectContent>
                {models.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name} ({m.providerName})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Temperature</label>
              <Input
                value={form.temperature}
                onChange={(e) => setForm((prev) => ({ ...prev, temperature: e.target.value }))}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Max Tokens</label>
              <Input
                value={form.maxTokens}
                onChange={(e) => setForm((prev) => ({ ...prev, maxTokens: e.target.value }))}
                className="h-8 text-xs"
              />
            </div>
          </div>

          {selectedModel?.capabilities.reasoning && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium">思考程度</label>
              <Select
                value={form.reasoningEffort}
                onValueChange={(v) =>
                  setForm((prev) => ({
                    ...prev,
                    reasoningEffort: v as ModelPlaygroundFormValues['reasoningEffort'],
                  }))
                }
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REASONING_EFFORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium">System Prompt</label>
            <Textarea
              value={form.systemPrompt}
              onChange={(e) => setForm((prev) => ({ ...prev, systemPrompt: e.target.value }))}
              rows={3}
              className="text-xs"
              placeholder="可选：设定模型角色与输出约束"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">测试输入</label>
            <Textarea
              value={form.prompt}
              onChange={(e) => setForm((prev) => ({ ...prev, prompt: e.target.value }))}
              rows={3}
              data-testid="playground-prompt-input"
              className="text-xs"
              placeholder="输入要发送给模型的测试指令"
            />
          </div>

          <Button
            onClick={() => void handleRunPlayground()}
            disabled={running || !selectedModel}
            data-testid="playground-run-btn"
            className="w-full"
          >
            <Play className="mr-1.5 h-3.5 w-3.5" />
            {running ? '运行中...' : '运行测试'}
          </Button>
        </Card>

        <div className="space-y-3 lg:col-span-2">
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-3">
              <div className="text-[11px] text-[var(--muted-foreground)]">首 Token 延迟</div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {result?.ttftMs != null ? `${result.ttftMs} ms` : '--'}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-[var(--muted-foreground)]">总响应耗时</div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {result ? `${result.durationMs} ms` : '--'}
              </div>
            </Card>
            <Card className="p-3">
              <div className="text-[11px] text-[var(--muted-foreground)]">Token 用量</div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {result?.usage ? result.usage.totalTokens : '--'}
              </div>
            </Card>
          </div>

          <Card className="min-h-[260px] p-4">
            <div className="mb-2 text-xs font-medium text-[var(--muted-foreground)]">
              模型响应输出
            </div>
            {result ? (
              result.ok ? (
                <div className="space-y-3">
                  {result.reasoningContent && (
                    <details className="rounded-lg border border-[var(--border)] bg-[var(--muted)]/40 p-3 text-xs text-[var(--muted-foreground)]">
                      <summary className="cursor-pointer font-medium text-[var(--foreground)]">
                        思考过程
                      </summary>
                      <pre className="mt-2 whitespace-pre-wrap leading-relaxed">
                        {result.reasoningContent}
                      </pre>
                    </details>
                  )}
                  <pre className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--foreground)]">
                    {result.content}
                  </pre>
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 p-3 text-xs text-[var(--destructive)]">
                  {result.error || '调用失败'}
                </div>
              )
            ) : (
              <div className="flex h-44 items-center justify-center text-xs text-[var(--muted-foreground)]">
                点击左侧「运行测试」发起真实模型调试请求
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
