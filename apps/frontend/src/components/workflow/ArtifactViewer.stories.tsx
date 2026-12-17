import type { Meta, StoryObj } from '@storybook/react-vite';
import { ArtifactViewer } from './ArtifactViewer.tsx';

const meta: Meta<typeof ArtifactViewer> = {
  title: 'Workflow/ArtifactViewer',
  component: ArtifactViewer,
};

export default meta;
type Story = StoryObj<typeof ArtifactViewer>;

export const WithItems: Story = {
  args: {
    artifacts: [
      {
        artifactId: 'art_1',
        runId: 'run_demo_1',
        nodeId: 'nd_calc',
        attempt: 1,
        sizeBytes: 128,
        name: 'outbound-calc-report.json',
        mimeType: 'application/json',
        version: 1,
        previewText: JSON.stringify({ batchId: 'BATCH-2026-001', passed: true }, null, 2),
      },
    ],
  },
};

export const Empty: Story = {
  args: { artifacts: [] },
};
