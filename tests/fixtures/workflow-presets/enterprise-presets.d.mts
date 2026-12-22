import type { WorkflowDSL } from '../../../packages/workflow-dsl/src/index.js';

export interface PresetAppSeed {
  appId: string;
  name: string;
  description: string;
  icon: string;
  versionId: string;
  workflow: WorkflowDSL;
}

export declare const REQUIREMENT_REVIEW_WORKFLOW_PRESET: WorkflowDSL;
export declare const BUSINESS_INSIGHT_WORKFLOW_PRESET: WorkflowDSL;
export declare const ALL_PRESET_APP_SEEDS: PresetAppSeed[];
