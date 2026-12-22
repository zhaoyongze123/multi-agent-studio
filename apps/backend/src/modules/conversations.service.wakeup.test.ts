import { describe, expect, it, vi } from 'vitest';
import type { StudioDb } from '../db/client.js';
import { ConversationsService } from './conversations.service.js';

describe('ConversationsService.handleWorkflowWakeup', () => {
  it('skips duplicate wakeupKey when a wakeup message already exists in DB', async () => {
    let selectCall = 0;
    const dbMock = {
      select: vi.fn().mockImplementation(() => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              selectCall += 1;
              if (selectCall === 1) {
                return [
                  {
                    id: 'run_1',
                    conversationId: 'conv_1',
                    latestSeq: 10,
                  },
                ];
              }
              // Second select checks existing wakeupKey message
              return [{ id: 'msg_existing_wakeup' }];
            },
          }),
        }),
      })),
    } as unknown as StudioDb;

    const appsService = { getById: vi.fn() };
    const runsService = {};
    const wfToolAdapter = {
      resolveApplicationCapabilities: vi.fn(),
      compileToolsForApplication: vi.fn(),
      buildRunDigests: vi.fn(),
    };
    const eventStore = {};
    const wbAdapter = { runTurn: vi.fn() };
    const nativeAdapter = { runTurn: vi.fn() };

    const service = new ConversationsService(
      dbMock,
      appsService as never,
      runsService as never,
      wfToolAdapter as never,
      eventStore as never,
      wbAdapter as never,
      nativeAdapter as never,
    );

    await service.handleWorkflowWakeup({
      runId: 'run_1',
      eventType: 'workflow.completed',
      wakeupKey: 'conv-wakeup:run_1:terminal:10',
    });

    expect(appsService.getById).not.toHaveBeenCalled();
    expect(wbAdapter.runTurn).not.toHaveBeenCalled();
    expect(nativeAdapter.runTurn).not.toHaveBeenCalled();
  });
});
