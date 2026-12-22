import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { RequestWithActor } from '../common/actor.guard.js';
import { NativeArtifactService } from '../runtime/agent/native/artifact-storage.service.js';
import { NativeArtifactsController } from './native-artifacts.controller.js';

describe('NativeArtifactsController', () => {
  it('returns metadata for authorized portal-user and enforces 403 / 404', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-ctrl-test-'));
    const service = new NativeArtifactService(undefined, root);
    const controller = new NativeArtifactsController(service);

    try {
      const allowed = await service.registerBinaryArtifact({
        runId: 'run_1',
        nodeId: 'node_1',
        attempt: 1,
        name: 'report.pdf',
        mimeType: 'application/pdf',
        bytes: Buffer.from('%PDF-1.4\n%%EOF\n', 'ascii'),
        sourceAgentId: 'agent-b',
        allowedAgentIds: ['portal-user'],
      });

      const meta = await controller.getMetadata(allowed.id);
      expect(meta.name).toBe('report.pdf');
      expect(meta.sha256).toBe(allowed.sha256);

      const restricted = await service.registerBinaryArtifact({
        runId: 'run_1',
        nodeId: 'node_1',
        attempt: 1,
        name: 'internal.json',
        mimeType: 'application/json',
        bytes: Buffer.from('{}', 'utf8'),
        sourceAgentId: 'agent-a',
        allowedAgentIds: ['agent-b'],
      });

      await expect(controller.getMetadata(restricted.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      // End user without ACL is forbidden
      await expect(
        controller.getMetadata(restricted.id, {
          actor: {
            userId: 'user_other',
            displayName: 'Other',
            email: '',
            role: 'end_user',
            status: 'active',
            mode: 'dev',
          },
        } as RequestWithActor),
      ).rejects.toBeInstanceOf(ForbiddenException);

      // Privileged admin can access portal-user artifact
      const adminMeta = await controller.getMetadata(allowed.id, {
        actor: {
          userId: 'admin_1',
          displayName: 'Admin',
          email: '',
          role: 'admin',
          status: 'active',
          mode: 'dev',
        },
      } as RequestWithActor);
      expect(adminMeta.id).toBe(allowed.id);

      await expect(controller.getMetadata('art_missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
