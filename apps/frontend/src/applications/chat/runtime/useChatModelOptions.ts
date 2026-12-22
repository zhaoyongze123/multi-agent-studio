import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ModelRuntimeOptionsDto } from '@studio/contracts';
import { studioApi } from '@/lib/api';

export type ConfiguredModelItem = Awaited<ReturnType<typeof studioApi.listModels>>['models'][number];

const MODEL_OPTIONS_STORAGE_KEY = 'studio.chat.modelOptions.v1';

function loadSavedModelOptions(): ModelRuntimeOptionsDto {
  try {
    const raw = localStorage.getItem(MODEL_OPTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: ModelRuntimeOptionsDto = {};
    if (typeof parsed.modelId === 'string' && parsed.modelId.trim()) {
      next.modelId = parsed.modelId.trim();
    }
    if (
      parsed.reasoningEffort === 'low' ||
      parsed.reasoningEffort === 'medium' ||
      parsed.reasoningEffort === 'high'
    ) {
      next.reasoningEffort = parsed.reasoningEffort;
    }
    if (typeof parsed.enableVision === 'boolean') {
      next.enableVision = parsed.enableVision;
    }
    return next;
  } catch {
    return {};
  }
}

function saveModelOptions(next: ModelRuntimeOptionsDto): void {
  try {
    localStorage.setItem(MODEL_OPTIONS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略隐私模式或存储配额异常
  }
}

export function useChatModelOptions() {
  const [modelOptions, setModelOptionsState] = useState<ModelRuntimeOptionsDto>(
    loadSavedModelOptions,
  );
  const modelOptionsRef = useRef<ModelRuntimeOptionsDto>(modelOptions);
  modelOptionsRef.current = modelOptions;

  const modelsQuery = useQuery({
    queryKey: ['models'],
    queryFn: () => studioApi.listModels(),
    staleTime: 60_000,
  });
  const availableModels = useMemo(
    () => modelsQuery.data?.models ?? [],
    [modelsQuery.data?.models],
  );

  useEffect(() => {
    if (!modelsQuery.isFetched || availableModels.length === 0) return;
    const currentId = modelOptionsRef.current.modelId;
    if (currentId && !availableModels.some((m) => m.id === currentId)) {
      const fallback = availableModels.find((m) => m.isDefault) ?? availableModels[0];
      if (fallback) {
        const next: ModelRuntimeOptionsDto = {
          modelId: fallback.id,
          reasoningEffort: fallback.defaultParams?.reasoningEffort ?? 'medium',
          enableVision: fallback.capabilities.vision,
        };
        setModelOptionsState(next);
        saveModelOptions(next);
      }
    }
  }, [modelsQuery.isFetched, availableModels]);

  const onModelOptionsChange = useCallback((next: ModelRuntimeOptionsDto) => {
    setModelOptionsState(next);
    saveModelOptions(next);
  }, []);

  return {
    availableModels,
    modelOptions,
    modelOptionsRef,
    onModelOptionsChange,
  };
}
