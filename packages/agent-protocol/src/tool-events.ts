import { z } from 'zod';

/** Opt-in A2A test-service extension carried by typed data Parts. It is not
 * part of the standard Workbench stream or inferred from text messages. */
export const STUDIO_TOOL_EVENT_METADATA_KEY = 'studio.tool-event.v1';
export const AgentToolEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('tool_started'),
    callId: z.string().min(1),
    toolName: z.string().min(1),
  }),
  z.object({
    type: z.literal('tool_completed'),
    callId: z.string().min(1),
    summary: z.string().optional(),
    failed: z.boolean().optional(),
  }),
]);
