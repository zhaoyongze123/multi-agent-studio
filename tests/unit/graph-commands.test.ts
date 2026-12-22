import { describe, expect, it } from 'vitest';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '../fixtures/workflow-presets/outbound-calc-workflow.mjs';
import {
  connectEdgeCommand,
  deleteEdgeCommand,
  deleteNodeCommand,
  duplicateNodeCommand,
  reconnectEdgeCommand,
  updateEdgeCommand,
} from '@/features/studio/graph-commands';

describe('graph-commands', () => {
  it('enforces self-loop and duplicate edge guards and syncs deleteEdgeCommand to DSL', () => {
    const selfLoop = connectEdgeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, {
      source: 'nd_calc',
      target: 'nd_calc',
    });
    expect(selfLoop.ok).toBe(false);

    const dup = connectEdgeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, {
      source: 'nd_start',
      target: 'nd_calc',
    });
    expect(dup.ok).toBe(false);

    const firstEdgeId = OUTBOUND_CALC_WORKFLOW_PRESET.edges[0]!.id;
    const afterDelete = deleteEdgeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, firstEdgeId);
    expect(afterDelete.edges.some((e) => e.id === firstEdgeId)).toBe(false);
    expect(afterDelete.edges).toHaveLength(OUTBOUND_CALC_WORKFLOW_PRESET.edges.length - 1);
  });

  it('supports edge update, reconnect, node duplicate, and node delete with impacted edge cleanup', () => {
    const edgeId = OUTBOUND_CALC_WORKFLOW_PRESET.edges[0]!.id;
    const updated = updateEdgeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, edgeId, {
      label: '校验连线',
      isRework: true,
      maxReworkCount: 2,
    });
    expect(updated.edges.find((e) => e.id === edgeId)).toMatchObject({
      label: '校验连线',
      isRework: true,
      maxReworkCount: 2,
    });

    const dupRes = duplicateNodeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, 'nd_calc');
    expect(dupRes).not.toBeNull();
    expect(dupRes!.nextDsl.nodes).toHaveLength(OUTBOUND_CALC_WORKFLOW_PRESET.nodes.length + 1);

    const reconnected = reconnectEdgeCommand(dupRes!.nextDsl, edgeId, {
      source: 'nd_start',
      target: dupRes!.duplicatedNodeId,
    });
    expect(reconnected.ok).toBe(true);
    if (reconnected.ok) {
      expect(reconnected.edge.target).toBe(dupRes!.duplicatedNodeId);
    }

    const delStart = deleteNodeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, 'nd_start');
    expect(delStart.removedNode).toBeNull();

    const delCalc = deleteNodeCommand(OUTBOUND_CALC_WORKFLOW_PRESET, 'nd_calc');
    expect(delCalc.removedNode?.id).toBe('nd_calc');
    expect(delCalc.impactedEdges.length).toBeGreaterThan(0);
    expect(
      delCalc.nextDsl.edges.some((e) => e.source === 'nd_calc' || e.target === 'nd_calc'),
    ).toBe(false);
  });

  it('analyzes node deletion references and executes atomic deleteElementsCommand', async () => {
    const { analyzeNodeDeletionImpact, deleteElementsCommand } =
      await import('@/features/studio/graph-commands');
    const impact = analyzeNodeDeletionImpact(OUTBOUND_CALC_WORKFLOW_PRESET, 'nd_calc');
    expect(impact.referencingNodeIds.length).toBeGreaterThan(0);
    expect(impact.referencingEdges.length).toBeGreaterThan(0);

    const atomic = deleteElementsCommand(
      OUTBOUND_CALC_WORKFLOW_PRESET,
      ['nd_calc'],
      [OUTBOUND_CALC_WORKFLOW_PRESET.edges[0]!.id],
    );
    expect(atomic.removedNodeIds).toEqual(['nd_calc']);
    expect(atomic.nextDsl.nodes.some((n) => n.id === 'nd_calc')).toBe(false);
    expect(
      atomic.nextDsl.edges.some((e) => e.source === 'nd_calc' || e.target === 'nd_calc'),
    ).toBe(false);
  });
});
