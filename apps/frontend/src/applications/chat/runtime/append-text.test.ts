import { describe, expect, it } from 'vitest';
import { extractAppendText } from './append-text';

describe('extractAppendText', () => {
  it('joins multiple text parts with newlines and trims the result', () => {
    expect(
      extractAppendText([
        { type: 'text', text: '  第一段' },
        { type: 'image', text: 'ignored' },
        { type: 'text', text: '第二段  ' },
      ]),
    ).toBe('第一段\n第二段');
  });

  it('ignores non-text parts and empty text', () => {
    expect(extractAppendText([{ type: 'image' }, { type: 'file' }, { type: 'text', text: '   ' }])).toBe('');
  });

  it('returns an empty string when there are no parts', () => {
    expect(extractAppendText([])).toBe('');
  });
});
