import { z } from 'zod';

export const SupervisorDecisionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('delegate'),
    mode: z.enum(['serial', 'parallel']),
    tasks: z
      .array(z.object({ agentId: z.string().min(1), instruction: z.string().min(1) }))
      .min(1)
      .max(20),
  }),
  z.object({ action: z.literal('finish'), output: z.record(z.unknown()) }),
]);
export type SupervisorDecision = z.infer<typeof SupervisorDecisionSchema>;

/** Legacy published flows returned business output directly or a single delegateTo. */
export function parseSupervisorDecision(
  output: Record<string, unknown>,
  goal: string,
): SupervisorDecision {
  if ('action' in output) return SupervisorDecisionSchema.parse(output);
  if (output.done === true || !('delegateTo' in output)) return { action: 'finish', output };
  if (typeof output.delegateTo !== 'string' || !output.delegateTo.trim()) {
    throw new Error('Invalid legacy supervisor delegation');
  }
  return {
    action: 'delegate',
    mode: 'serial',
    tasks: [
      {
        agentId: output.delegateTo,
        instruction:
          typeof output.taskInstruction === 'string' && output.taskInstruction.trim()
            ? output.taskInstruction
            : goal,
      },
    ],
  };
}
