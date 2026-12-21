import { describe, expect, it } from 'vitest';
import {
  buildExternalActionManifest,
  buildStandardWorkflowLifecycleTools,
} from '@studio/agent-protocol';
import { mapManifestToWorkbenchOpenApi } from '../adapters/workbench-action.mapper.js';
import {
  buildWorkbenchActionKey,
  buildWorkbenchActionOpenApiDocument,
} from './workbench-action-contract.service.js';

describe('ExternalActionManifest & WorkbenchOpenApiMapper', () => {
  it('builds a platform-agnostic ExternalActionManifest without platform-specific fields', () => {
    const manifest = buildExternalActionManifest({
      applicationId: 'app_biz_1',
      applicationName: '经营分析助手',
      version: '2.0.0',
      tools: [
        {
          name: 'start_business_analysis',
          description: '启动经营数据分析工作流',
          kind: 'workflow_start',
          workflowId: 'wf_1',
          workflowName: '经营分析流程',
          parametersSchema: {
            type: 'object',
            properties: {
              batchId: { type: 'string', description: '批次号' },
            },
            required: ['batchId'],
          },
        },
        ...buildStandardWorkflowLifecycleTools(),
      ],
    });

    expect(manifest.applicationId).toBe('app_biz_1');
    expect(manifest.actions).toHaveLength(6);

    const startAction = manifest.actions.find((a) => a.toolName === 'start_business_analysis');
    expect(startAction).toBeDefined();
    expect(startAction?.actionId).toBe('studio.app_biz_1.start_business_analysis');
    expect(startAction?.requiredScopes).toEqual(['workflow.execute']);
    expect(startAction).not.toHaveProperty('x-workbench-action');
  });

  it('maps ExternalActionManifest into OpenAPI 3.0.3 with x-workbench extensions', () => {
    const manifest = buildExternalActionManifest({
      applicationId: 'app_biz_1',
      applicationName: '经营分析助手',
      version: '2.0.0',
      tools: [
        {
          name: 'start_business_analysis',
          description: '启动经营数据分析工作流',
          kind: 'workflow_start',
          workflowId: 'wf_1',
          workflowName: '经营分析流程',
          parametersSchema: {
            type: 'object',
            properties: {
              batchId: { type: 'string', description: '批次号' },
            },
            required: ['batchId'],
          },
        },
        ...buildStandardWorkflowLifecycleTools(),
      ],
    });

    const doc = mapManifestToWorkbenchOpenApi(manifest) as {
      openapi: string;
      paths: Record<string, { post: Record<string, unknown> }>;
    };

    expect(doc.openapi).toBe('3.0.3');

    const startOp = doc.paths['/api/workbench-actions/app_biz_1/start_business_analysis']?.post;
    expect(startOp).toBeDefined();
    expect(startOp?.['x-workbench-action']).toBe(
      buildWorkbenchActionKey('app_biz_1', 'start_business_analysis'),
    );
    expect(startOp?.['x-workbench-required-scopes']).toEqual(['workflow.execute']);
    expect(startOp?.['x-workbench-identity-modes']).toEqual([
      'application',
      'user_delegated',
    ]);

    const statusOp = doc.paths['/api/workbench-actions/app_biz_1/get_workflow_status']?.post;
    expect(statusOp?.['x-workbench-required-scopes']).toEqual(['workflow.read']);

    const cancelOp = doc.paths['/api/workbench-actions/app_biz_1/cancel_workflow']?.post;
    expect(cancelOp?.['x-workbench-required-scopes']).toEqual(['workflow.control']);

    const compatDoc = buildWorkbenchActionOpenApiDocument({
      applicationId: 'app_biz_1',
      applicationName: '经营分析助手',
      version: '2.0.0',
      tools: buildStandardWorkflowLifecycleTools(),
    }) as { openapi: string };
    expect(compatDoc.openapi).toBe('3.0.3');
  });
});
