import type { ConversationMessagePartDto } from '@studio/contracts';
import { describe, expect, it } from 'vitest';
import {
  collectVisibleCitations,
  projectMessagePartsForRender,
  shouldHideStructuredResultHeadline,
} from './message-parts-projection';

const text = (id: string, value: string, phase?: 'intro' | 'reply' | 'conclusion' | 'fallback_summary'): ConversationMessagePartDto => ({
  kind: 'text',
  id,
  ...(phase ? { phase } : {}),
  text: value,
});

const toolCall = (callId: string): ConversationMessagePartDto => ({
  kind: 'tool_call',
  callId,
  toolName: 'start_workflow',
  status: 'completed',
});

const workflowCall = (callId: string, runId = 'run_1'): ConversationMessagePartDto => ({
  kind: 'workflow_call',
  callId,
  toolName: 'start_workflow',
  workflowId: 'wf_1',
  workflowName: '测试流程',
  runId,
  status: 'completed',
});

const artifact = (artifactId: string): ConversationMessagePartDto => ({
  kind: 'artifact',
  artifactId,
  runId: 'run_1',
  name: `${artifactId}.md`,
  mimeType: 'text/markdown',
  sizeBytes: 10,
  version: 1,
});

const citation = (id: string, label: string): ConversationMessagePartDto => ({
  kind: 'citation',
  id,
  refType: 'artifact',
  label,
  artifactId: 'art_1',
  runId: 'run_1',
});

describe('message parts business projection', () => {
  it('deduplicates underlying tool_call by workflow_call callId only in business surface', () => {
    const parts = [text('t1', '开场', 'intro'), workflowCall('call_1'), toolCall('call_1')];
    expect(projectMessagePartsForRender(parts).map((p) => p.kind)).toEqual(['text', 'workflow_call']);
    expect(projectMessagePartsForRender(parts, { surface: 'diagnostic' }).map((p) => p.kind)).toEqual([
      'text',
      'workflow_call',
      'tool_call',
    ]);
  });

  it('drops fallback_summary when primary text exists, keeps it otherwise', () => {
    const withPrimary = [text('t1', '正文', 'reply'), text('f1', '兜底摘要', 'fallback_summary')];
    expect(projectMessagePartsForRender(withPrimary)).toHaveLength(1);
    const onlyFallback = [text('f1', '兜底摘要', 'fallback_summary')];
    expect(projectMessagePartsForRender(onlyFallback)).toHaveLength(1);
  });

  it('orders business content before artifacts and citations', () => {
    const parts = [
      artifact('art_1'),
      citation('c1', '报告'),
      text('t1', '结论', 'conclusion'),
      workflowCall('wf_1'),
    ];
    expect(projectMessagePartsForRender(parts).map((p) => p.kind)).toEqual([
      'text',
      'workflow_call',
      'artifact',
      'citation',
    ]);
    expect(projectMessagePartsForRender(parts, { surface: 'diagnostic' }).map((p) => p.kind)).toEqual([
      'artifact',
      'citation',
      'text',
      'workflow_call',
    ]);
  });

  it('hides structured result headline when visible narrative text exists', () => {
    expect(shouldHideStructuredResultHeadline([text('t1', '结论', 'conclusion')])).toBe(true);
    expect(shouldHideStructuredResultHeadline([text('t1', '   ')])).toBe(false);
    expect(shouldHideStructuredResultHeadline([workflowCall('wf_1')])).toBe(false);
  });

  it('aggregates citations and prefers referenced indices with fallback to all verifiable sources', () => {
    const parts = [
      text('t1', '依据见 [2]'),
      citation('c1', '来源一'),
      citation('c2', '来源二'),
    ];
    expect(collectVisibleCitations(parts).map((c) => c.index)).toEqual([2]);
    expect(collectVisibleCitations([text('t1', '无编号'), ...parts.slice(1)]).map((c) => c.index)).toEqual([
      1, 2,
    ]);
    expect(collectVisibleCitations(parts, { surface: 'diagnostic' }).map((c) => c.index)).toEqual([1, 2]);
  });
});
