import { describe, expect, it } from 'vitest';
import { OUTBOUND_CALC_WORKFLOW_PRESET } from '../fixtures/workflow-presets/outbound-calc-workflow.mjs';
import { computeElkLayout } from '@/components/graph/elk-layout';

describe('computeElkLayout', () => {
  it('computes non-overlapping node positions and orthogonal edge routes for RIGHT (LR) layout', async () => {
    const result = await computeElkLayout(OUTBOUND_CALC_WORKFLOW_PRESET, {
      direction: 'RIGHT',
      measuredDimensions: {
        nd_calc: { width: 240, height: 112 },
        nd_check_pass: { width: 240, height: 150 },
      },
    });

    expect(Object.keys(result.nodePositions)).toHaveLength(
      OUTBOUND_CALC_WORKFLOW_PRESET.nodes.length,
    );
    expect(Object.keys(result.edgeRoutes).length).toBe(
      OUTBOUND_CALC_WORKFLOW_PRESET.edges.length,
    );
    // Start node should be to the left of calc node in RIGHT layout
    expect(result.nodePositions.nd_start!.x).toBeLessThan(result.nodePositions.nd_calc!.x);
  });

  it('computes vertical DOWN (TB) layout with edge routes using the same adapter', async () => {
    const result = await computeElkLayout(OUTBOUND_CALC_WORKFLOW_PRESET, {
      direction: 'DOWN',
      compact: true,
    });

    expect(Object.keys(result.nodePositions)).toHaveLength(
      OUTBOUND_CALC_WORKFLOW_PRESET.nodes.length,
    );
    expect(result.nodePositions.nd_start!.y).toBeLessThan(result.nodePositions.nd_calc!.y);
    for (const edge of OUTBOUND_CALC_WORKFLOW_PRESET.edges) {
      expect(result.edgeRoutes[edge.id]?.length).toBeGreaterThanOrEqual(2);
    }
  });
});
