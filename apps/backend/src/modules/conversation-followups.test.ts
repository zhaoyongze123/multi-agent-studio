import { describe, expect, it } from 'vitest';
import { buildSuggestedFollowups, extractAnswerSnippet } from './conversation-followups.js';

describe('extractAnswerSnippet', () => {
  it('extracts a concise snippet from markdown answer without markup', () => {
    const snippet = extractAnswerSnippet(
      '## 核验结论\n\n本次核验共发现 **1 项差异**，差异率为 1.5%。建议复核合同金额。',
    );
    expect(snippet).toContain('核验');
    expect(snippet).not.toContain('**');
    expect(snippet.length).toBeLessThanOrEqual(37);
  });

  it('returns empty string for empty answer', () => {
    expect(extractAnswerSnippet('   ')).toBe('');
  });
});

describe('buildSuggestedFollowups', () => {
  it('builds semantic non-execute followups for completed runs without recommending re-execution', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_summary',
      answerText: '## 合同差异核对\n\n本次核验发现 1 项金额差异，建议核对条款。\n\n## 风险评估\n\n整体风险可控。',
      runId: 'run_1',
      runStatus: 'completed',
      workflowName: '合同核验流程',
      citations: [
        {
          kind: 'citation',
          id: 'cit_art_1',
          refType: 'artifact',
          label: '核验报告.md',
          detail: 'v1',
          runId: 'run_1',
          artifactId: 'art_1',
          version: 1,
          locator: { heading: '合同差异核对', lineStart: 1, lineEnd: 3 },
          excerpt: '差异 1 项',
        },
      ],
    });

    expect(followups).toHaveLength(3);
    expect(followups.every((f) => f.intent !== 'execute')).toBe(true);
    expect(followups[0]?.label).toContain('合同差异核对');
    expect(followups[0]?.intent).toBe('explain');
    expect(followups[1]?.label).toContain('核验报告.md');
    expect(followups[1]?.references?.[0]).toMatchObject({ kind: 'artifact', sourceId: 'art_1' });
    expect(followups[2]?.intent).toBe('ask');
  });

  it('only recommends execute retry when the workflow run failed or was cancelled', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_failed',
      answerText: '执行过程中发生连接超时，未能完成。',
      runId: 'run_failed_1',
      runStatus: 'failed',
      workflowName: '合同核验流程',
    });

    expect(followups).toHaveLength(3);
    expect(followups[0]?.label).toBe('排查失败原因');
    expect(followups[2]?.label).toBe('重试当前流程');
    expect(followups[2]?.intent).toBe('execute');
    expect(followups[2]?.references?.[0]).toMatchObject({ kind: 'run', runId: 'run_failed_1' });
  });

  it('generates read-only followups for plain answers without runs', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_plain',
      answerText: '你好，我可以协助分析业务数据、生成核验报告并总结要点。',
    });
    expect(followups).toHaveLength(3);
    expect(followups.every((f) => f.intent !== 'execute')).toBe(true);
    expect(followups.every((f) => !f.references || f.references.length === 0)).toBe(true);
    expect(followups.every((f) => f.label.length > 0 && f.prompt.length > 0)).toBe(true);
  });

  it('deduplicates identical followups and clips overlong prompts', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_long',
      answerText: `结论：${'非常长的回答内容'.repeat(20)}`,
      runId: 'run_2',
      runStatus: 'completed',
      workflowName: `超长流程名称${'甲'.repeat(80)}`,
    });
    expect(followups.length).toBeLessThanOrEqual(3);
    for (const followup of followups) {
      expect(followup.label.length).toBeLessThanOrEqual(60);
      expect(followup.prompt.length).toBeLessThanOrEqual(400);
    }
    const keys = followups.map((f) => `${f.label}::${f.prompt}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('strips section numbering and incomplete bracket fragments from followup labels', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_clean',
      answerText: '## 一、报告原始事实（calc-report-v1.md）\n\n本次核验发现 1 项差异。',
      runId: 'run_clean',
      runStatus: 'completed',
    });
    expect(followups.length).toBeGreaterThanOrEqual(1);
    for (const f of followups) {
      expect(f.label).not.toContain('一、');
      expect(f.label).not.toMatch(/（[^）]*$/);
    }
  });

  it('filters markdown table separator dashes and runId tokens from snippets and followups', () => {
    const snippet = extractAnswerSnippet(
      '| 项目 | 数值 |\n| --- | --- |\n| 实发 | 320 |\n\n已完成核验（runId: run_12345）。',
    );
    expect(snippet).not.toContain('--');
    expect(snippet).not.toContain('run_12345');
  });

  it('returns empty followups for apology, refusal, or capability-unsupported answers', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_refusal',
      answerText:
        '抱歉，这张附件 iShot_2026-11-19_16.19.09.png（PNG 图片，约 532 KB）我这边读取到的只是二进制文件信息，里面没有可提取的文字内容，因此看不到图里的具体画面。',
    });
    expect(followups).toEqual([]);
  });
});
