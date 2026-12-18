import { describe, expect, it } from 'vitest';
import { parseSupervisorDecision } from './supervisor-decision.js';

describe('supervisor decision compatibility', () => {
  it('supports legacy output and explicit structured parallel delegation', () => {
    expect(parseSupervisorDecision({ summary: 'legacy' }, 'goal')).toEqual({
      action: 'finish',
      output: { summary: 'legacy' },
    });
    expect(parseSupervisorDecision({ delegateTo: 'a' }, 'goal')).toEqual({
      action: 'delegate',
      mode: 'serial',
      tasks: [{ agentId: 'a', instruction: 'goal' }],
    });
    expect(
      parseSupervisorDecision(
        {
          action: 'delegate',
          mode: 'parallel',
          tasks: [
            { agentId: 'a', instruction: 'A' },
            { agentId: 'a', instruction: 'B' },
          ],
        },
        'goal',
      ),
    ).toMatchObject({ mode: 'parallel' });
    expect(() =>
      parseSupervisorDecision({ action: 'delegate', mode: 'parallel', tasks: [] }, 'goal'),
    ).toThrow();
    expect(() => parseSupervisorDecision({ delegateTo: 123 }, 'goal')).toThrow();
  });
});
