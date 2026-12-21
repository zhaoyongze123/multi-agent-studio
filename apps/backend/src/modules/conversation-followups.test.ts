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
  it('builds at most three relevant followups with real run/artifact references', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_summary',
      answerText: '本次核验发现 1 项差异，差异率为 1.5%。请复核合同金额。',
      runId: 'run_1',
      workflowName: '出库核验流程',
      runInput: { batchId: 'BATCH-2026-001' },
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
          locator: { heading: '测试出库核验报告', lineStart: 1, lineEnd: 3 },
          excerpt: '差异 1 项',
        },
      ],
    });

    expect(followups).toHaveLength(3);
    expect(followups[0]?.label).toBe('分析异常原因');
    expect(followups[0]?.intent).toBe('explain');
    expect(followups[0]?.references?.[0]).toMatchObject({
      kind: 'run',
      runId: 'run_1',
    });
    expect(followups[1]?.label).toBe('查看数据依据');
    expect(followups[1]?.references?.[0]).toMatchObject({ kind: 'artifact', sourceId: 'art_1' });
    // 执行类推荐追问必须标记为 execute，由前端确认流程与后端 confirmed 校验兜底
    expect(followups[2]?.intent).toBe('execute');
    expect(followups[2]?.prompt).toContain('BATCH-2026-001');
    expect(followups[2]?.references?.[0]).toMatchObject({ kind: 'run', runId: 'run_1' });
  });

  it('generates read-only followups for plain answers without runs', () => {
    const followups = buildSuggestedFollowups({
      messageId: 'msg_plain',
      answerText: '你好，我可以协助核验出库数据、生成核验报告并发起审批。',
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
});
