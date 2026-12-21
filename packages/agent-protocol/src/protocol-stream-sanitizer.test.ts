import { describe, expect, it } from 'vitest';
import {
  ProtocolStreamSanitizer,
  sanitizeProtocolText,
} from './protocol-stream-sanitizer.js';

describe('ProtocolStreamSanitizer', () => {
  it('strips DeepSeek <||DSML||calls> blocks while preserving surrounding business text', () => {
    const raw =
      '正在核查批次数据。\n' +
      '<||DSML||calls><||DSML||invoke name="query_outbound_batch_detail">' +
      '<||DSML||parameter name="batch_id" string="true">BATCH-2026-001</||DSML||parameter>' +
      '</||DSML||invoke></||DSML||calls>\n' +
      '核查结果：实发 1,200，差异率 0.00%。';

    const result = sanitizeProtocolText(raw);
    expect(result.visibleText).toBe('正在核查批次数据。\n\n核查结果：实发 1,200，差异率 0.00%。');
    expect(result.diagnostics).toBeDefined();
    expect(result.diagnostics?.leakedProtocolCount).toBe(1);
    expect(result.diagnostics?.leakedProtocolRaw[0]).toContain('query_outbound_batch_detail');
  });

  it('handles fullwidth <｜DSML｜function_calls> split across arbitrary 3-char streaming chunks', () => {
    const raw =
      '开始核验' +
      '<｜DSML｜function_calls><｜DSML｜invoke name="calculate_discrepancy">' +
      '<｜DSML｜parameter name="batchId">BATCH-2026-001</｜DSML｜parameter>' +
      '</｜DSML｜invoke></｜DSML｜function_calls>' +
      '已完成。';

    const sanitizer = new ProtocolStreamSanitizer();
    let streamed = '';
    for (let i = 0; i < raw.length; i += 3) {
      streamed += sanitizer.push(raw.slice(i, i + 3));
    }
    streamed += sanitizer.flush();

    expect(streamed).toBe('开始核验已完成。');
    expect(sanitizer.hasLeakedProtocol()).toBe(true);
    expect(sanitizer.getDiagnostics()?.leakedProtocolRaw[0]).toContain('calculate_discrepancy');
  });

  it('isolates unclosed DSML blocks at EOF into diagnostics without leaking to user text', () => {
    const sanitizer = new ProtocolStreamSanitizer();
    let out = sanitizer.push('前置说明');
    out += sanitizer.push('<||DSML||calls><||DSML||invoke name="sync_batch">');
    out += sanitizer.flush();

    expect(out).toBe('前置说明');
    expect(sanitizer.hasLeakedProtocol()).toBe(true);
    expect(sanitizer.getDiagnostics()?.leakedProtocolCount).toBe(1);
  });

  it('preserves normal mathematical comparisons and markdown angle brackets intact', () => {
    const raw = '当差异率 < 2% 且 0 < 异常数 <= 5 时自动通过核验。';
    const result = sanitizeProtocolText(raw);
    expect(result.visibleText).toBe(raw);
    expect(result.diagnostics).toBeUndefined();
  });

  it('strips <tool_call> and <function_calls> XML leaks', () => {
    const raw = '汇报如下：<tool_call>{"name":"query","args":{}}</tool_call>核验通过。';
    const result = sanitizeProtocolText(raw);
    expect(result.visibleText).toBe('汇报如下：核验通过。');
    expect(result.diagnostics?.leakedProtocolCount).toBe(1);
  });

  it('strips spaced DeepSeek < | | DSML | | calls> blocks including 1-char streaming chunks', () => {
    const raw =
      '我会拉取批次 BATCH-2026-002 的出库与开票明细。\n\n' +
      '< | | DSML | | calls> < | | DSML | | invoke name="query_outbound_sku_detail"> ' +
      '< | | DSML | | parameter name="batchId" string="true">BATCH-2026-002</ | | DSML | | parameter> ' +
      '< | | DSML | | parameter name="dataRevision" string="false">1</ | | DSML | | parameter> ' +
      '</ | | DSML | | invoke> < | | DSML | | invoke name="get_batch_data_revisions"> ' +
      '< | | DSML | | parameter name="batchId" string="true">BATCH-2026-002</ | | DSML | | parameter> ' +
      '</ | | DSML | | invoke> </ | | DSML | | calls>';

    const single = sanitizeProtocolText(raw);
    expect(single.visibleText).toBe('我会拉取批次 BATCH-2026-002 的出库与开票明细。');
    expect(single.diagnostics?.leakedProtocolCount).toBe(1);
    expect(single.diagnostics?.leakedProtocolRaw[0]).toContain('query_outbound_sku_detail');

    const sanitizer = new ProtocolStreamSanitizer();
    let streamed = '';
    for (let i = 0; i < raw.length; i += 2) {
      streamed += sanitizer.push(raw.slice(i, i + 2));
    }
    streamed += sanitizer.flush();

    expect(streamed.trim()).toBe('我会拉取批次 BATCH-2026-002 的出库与开票明细。');
    expect(sanitizer.hasLeakedProtocol()).toBe(true);
    expect(sanitizer.getDiagnostics()?.leakedProtocolRaw[0]).toContain('get_batch_data_revisions');
  });
});
