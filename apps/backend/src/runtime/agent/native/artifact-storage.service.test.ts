import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NativeArtifactAccessDeniedError,
  NativeArtifactService,
} from './artifact-storage.service.js';

describe('NativeArtifactService', () => {
  it('stores binary originals, enforces ACL, preserves lineage, builds Manifest entries, and cleans up', async () => {
    const storageRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'native-art-test-'));
    const service = new NativeArtifactService(undefined, storageRoot);

    try {
      const fakeXlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
      const expectedSha = crypto.createHash('sha256').update(fakeXlsxBytes).digest('hex');

      const upstream = await service.registerBinaryArtifact({
        runId: 'run_art_1',
        nodeId: 'node_a',
        attempt: 1,
        name: 'analysis.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        bytes: fakeXlsxBytes,
        sourceAgentId: 'agent-a',
        allowedAgentIds: ['agent-b'],
      });
      expect(upstream.sha256).toBe(expectedSha);

      // Unauthorized agent blocked
      await expect(
        service.readAuthorized(upstream.id, 'agent-c-unauthorized'),
      ).rejects.toBeInstanceOf(NativeArtifactAccessDeniedError);

      // Authorized agent receives exact Uint8Array Manifest entry
      const { entries, records } = await service.buildManifestInputs(
        [upstream.id],
        'agent-b',
        'inputs',
      );
      expect(records).toHaveLength(1);
      const entry = entries['inputs/analysis.xlsx'];
      expect(entry?.type).toBe('file');
      if (entry?.type === 'file') {
        expect(entry.content).toBeInstanceOf(Uint8Array);
        const actualHash = crypto
          .createHash('sha256')
          .update(entry.content as Uint8Array)
          .digest('hex');
        expect(actualHash).toBe(expectedSha);
      }

      // Derived artifact preserves lineage
      const pdfBytes = Buffer.from('%PDF-1.4\n%%EOF\n', 'ascii');
      const derived = await service.registerBinaryArtifact({
        runId: 'run_art_1',
        nodeId: 'node_b',
        attempt: 1,
        name: 'report.pdf',
        mimeType: 'application/pdf',
        bytes: new Uint8Array(pdfBytes),
        sourceAgentId: 'agent-b',
        allowedAgentIds: [],
        parentArtifactIds: [upstream.id],
      });
      expect(derived.parentArtifactIds).toEqual([upstream.id]);

      // Lifecycle cleanup
      await service.deleteArtifact(upstream.id);
      await expect(service.readAuthorized(upstream.id, 'agent-a')).rejects.toThrow();
    } finally {
      await fs.rm(storageRoot, { recursive: true, force: true });
    }
  });
});
