import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { file, type Entry, type SandboxSession } from '@openai/agents-core/sandbox';
import { eq } from 'drizzle-orm';
import type { StudioDb } from '../../../db/client.js';
import { artifacts } from '../../../db/schema.js';
import { STUDIO_DB } from '../../../modules/studio.tokens.js';
import type { NativeSandboxManager } from './sandbox-manager.js';

export class NativeArtifactAccessDeniedError extends Error {
  constructor(artifactId: string, requesterAgentId: string) {
    super(`Agent "${requesterAgentId}" is not authorized to read artifact "${artifactId}"`);
    this.name = 'NativeArtifactAccessDeniedError';
  }
}

export interface BinaryArtifactRecord {
  id: string;
  runId: string;
  nodeId: string;
  attempt: number;
  name: string;
  mimeType: string;
  sizeBytes: number;
  version: number;
  sha256: string;
  storagePath: string;
  sourceAgentId: string;
  parentArtifactIds: string[];
  allowedAgentIds: string[];
  createdAt: string;
}

export interface RegisterBinaryArtifactInput {
  runId: string;
  nodeId: string;
  attempt: number;
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  sourceAgentId: string;
  allowedAgentIds: readonly string[];
  parentArtifactIds?: readonly string[];
  version?: number;
  previewText?: string;
}

@Injectable()
export class NativeArtifactService {
  private readonly storageRoot: string;
  private readonly memoryRecords = new Map<string, BinaryArtifactRecord>();

  constructor(
    @Optional() @Inject(STUDIO_DB) private readonly db?: StudioDb,
    @Optional() storageRootOverride?: string,
  ) {
    this.storageRoot =
      storageRootOverride?.trim() ||
      process.env.ARTIFACT_STORAGE_DIR?.trim() ||
      path.resolve(process.cwd(), '.data/artifacts');
  }

  private resolveBlobPath(storagePath: string): string {
    return path.resolve(this.storageRoot, storagePath);
  }

  async registerBinaryArtifact(
    input: RegisterBinaryArtifactInput,
  ): Promise<BinaryArtifactRecord> {
    const id = `art_${crypto.randomUUID().replaceAll('-', '').slice(0, 14)}`;
    const digest = crypto.createHash('sha256').update(input.bytes).digest('hex');
    const storagePath = path.join('blobs', `${id}.bin`);
    const absPath = this.resolveBlobPath(storagePath);

    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, input.bytes);

    const allowedAgentIds = Array.from(
      new Set([input.sourceAgentId, ...input.allowedAgentIds]),
    );
    const parentArtifactIds = [...(input.parentArtifactIds ?? [])];
    const version = input.version ?? 1;
    const now = new Date();

    const record: BinaryArtifactRecord = {
      id,
      runId: input.runId,
      nodeId: input.nodeId,
      attempt: input.attempt,
      name: input.name,
      mimeType: input.mimeType,
      sizeBytes: input.bytes.byteLength,
      version,
      sha256: digest,
      storagePath,
      sourceAgentId: input.sourceAgentId,
      parentArtifactIds,
      allowedAgentIds,
      createdAt: now.toISOString(),
    };

    if (this.db) {
      await this.db.insert(artifacts).values({
        id: record.id,
        runId: record.runId,
        nodeId: record.nodeId,
        attempt: record.attempt,
        name: record.name,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        version: record.version,
        contentText: input.previewText ?? `[binary:${record.mimeType}:${record.sizeBytes}B]`,
        sha256: record.sha256,
        storagePath: record.storagePath,
        sourceAgentId: record.sourceAgentId,
        parentArtifactIdsJson: record.parentArtifactIds,
        allowedAgentIdsJson: record.allowedAgentIds,
        createdAt: now,
      });
    } else {
      this.memoryRecords.set(record.id, record);
    }

    return record;
  }

  async exportFromSandbox(
    sandboxManager: NativeSandboxManager,
    session: SandboxSession,
    files: ReadonlyArray<{ path: string; mimeType: string }>,
    meta: {
      runId: string;
      nodeId: string;
      attempt: number;
      sourceAgentId: string;
      allowedAgentIds: readonly string[];
      parentArtifactIds?: readonly string[];
    },
  ): Promise<BinaryArtifactRecord[]> {
    const results: BinaryArtifactRecord[] = [];
    for (const item of files) {
      const exported = await sandboxManager.exportFile(session, item.path);
      const record = await this.registerBinaryArtifact({
        runId: meta.runId,
        nodeId: meta.nodeId,
        attempt: meta.attempt,
        name: path.posix.basename(exported.path),
        mimeType: item.mimeType,
        bytes: exported.bytes,
        sourceAgentId: meta.sourceAgentId,
        allowedAgentIds: meta.allowedAgentIds,
        ...(meta.parentArtifactIds ? { parentArtifactIds: meta.parentArtifactIds } : {}),
      });
      results.push(record);
    }
    return results;
  }

  private async getRecord(artifactId: string): Promise<BinaryArtifactRecord> {
    if (!this.db) {
      const rec = this.memoryRecords.get(artifactId);
      if (!rec) throw new Error(`Artifact "${artifactId}" not found`);
      return rec;
    }

    const rows = await this.db
      .select()
      .from(artifacts)
      .where(eq(artifacts.id, artifactId))
      .limit(1);
    const row = rows[0];
    if (!row || !row.storagePath || !row.sha256) {
      throw new Error(`Binary artifact "${artifactId}" not found`);
    }
    return {
      id: row.id,
      runId: row.runId,
      nodeId: row.nodeId,
      attempt: row.attempt,
      name: row.name,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      version: row.version,
      sha256: row.sha256,
      storagePath: row.storagePath,
      sourceAgentId: row.sourceAgentId ?? '',
      parentArtifactIds: row.parentArtifactIdsJson ?? [],
      allowedAgentIds: row.allowedAgentIdsJson ?? [],
      createdAt: row.createdAt.toISOString(),
    };
  }

  async readAuthorized(
    artifactId: string,
    requesterAgentId: string,
  ): Promise<{ record: BinaryArtifactRecord; bytes: Uint8Array }> {
    const record = await this.getRecord(artifactId);
    if (!record.allowedAgentIds.includes(requesterAgentId)) {
      throw new NativeArtifactAccessDeniedError(artifactId, requesterAgentId);
    }

    const buf = await fs.readFile(this.resolveBlobPath(record.storagePath));
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    const actualHash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (actualHash !== record.sha256 || bytes.byteLength !== record.sizeBytes) {
      throw new Error(`Artifact "${artifactId}" SHA-256 or byte size mismatch`);
    }
    return { record, bytes };
  }

  async buildManifestInputs(
    artifactIds: readonly string[],
    requesterAgentId: string,
    targetDir = 'inputs',
  ): Promise<{ entries: Record<string, Entry>; records: BinaryArtifactRecord[] }> {
    const entries: Record<string, Entry> = {};
    const records: BinaryArtifactRecord[] = [];
    for (const artifactId of artifactIds) {
      const { record, bytes } = await this.readAuthorized(artifactId, requesterAgentId);
      const safeName = path.posix.basename(record.name);
      entries[path.posix.join(targetDir, safeName)] = file({ content: bytes });
      records.push(record);
    }
    return { entries, records };
  }

  async deleteArtifact(artifactId: string): Promise<void> {
    const record = await this.getRecord(artifactId);
    await fs.rm(this.resolveBlobPath(record.storagePath), { force: true });
    if (this.db) {
      await this.db.delete(artifacts).where(eq(artifacts.id, artifactId));
    } else {
      this.memoryRecords.delete(artifactId);
    }
  }
}
