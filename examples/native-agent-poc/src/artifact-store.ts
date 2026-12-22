import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { file, type Entry } from '@openai/agents-core/sandbox';
import { sha256 } from './utils.js';

export interface ArtifactRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  sourceAgentId: string;
  runId: string;
  parentArtifactIds: string[];
  allowedAgentIds: string[];
  createdAt: string;
  storageRelPath: string;
}

export class ArtifactAccessDeniedError extends Error {
  constructor(artifactId: string, requesterAgentId: string) {
    super(`Agent "${requesterAgentId}" is not authorized to access artifact "${artifactId}"`);
    this.name = 'ArtifactAccessDeniedError';
  }
}

export interface RegisterArtifactParams {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  sourceAgentId: string;
  runId: string;
  allowedAgentIds: readonly string[];
  parentArtifactIds?: readonly string[];
}

export class LocalArtifactStore {
  private readonly blobsDir: string;
  private readonly indexPath: string;

  constructor(private readonly storeDir: string) {
    this.blobsDir = path.join(storeDir, 'blobs');
    this.indexPath = path.join(storeDir, 'index.json');
  }

  async init(): Promise<void> {
    await fs.mkdir(this.blobsDir, { recursive: true });
    try {
      await fs.access(this.indexPath);
    } catch {
      await fs.writeFile(this.indexPath, '[]', 'utf8');
    }
  }

  private async readIndex(): Promise<ArtifactRecord[]> {
    const raw = await fs.readFile(this.indexPath, 'utf8');
    return JSON.parse(raw) as ArtifactRecord[];
  }

  private async writeIndex(records: readonly ArtifactRecord[]): Promise<void> {
    await fs.writeFile(this.indexPath, JSON.stringify(records, null, 2), 'utf8');
  }

  async register(params: RegisterArtifactParams): Promise<ArtifactRecord> {
    await this.init();
    const id = `art_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const storageRelPath = path.join('blobs', `${id}.bin`);
    const blobAbsPath = path.join(this.storeDir, storageRelPath);
    const digest = sha256(params.bytes);

    await fs.writeFile(blobAbsPath, params.bytes);

    const record: ArtifactRecord = {
      id,
      name: params.name,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.byteLength,
      sha256: digest,
      sourceAgentId: params.sourceAgentId,
      runId: params.runId,
      parentArtifactIds: [...(params.parentArtifactIds ?? [])],
      allowedAgentIds: Array.from(new Set([params.sourceAgentId, ...params.allowedAgentIds])),
      createdAt: new Date().toISOString(),
      storageRelPath,
    };

    const records = await this.readIndex();
    records.push(record);
    await this.writeIndex(records);
    return record;
  }

  async readAuthorized(
    artifactId: string,
    requesterAgentId: string,
  ): Promise<{ record: ArtifactRecord; bytes: Uint8Array }> {
    const records = await this.readIndex();
    const record = records.find((item) => item.id === artifactId);
    if (!record) {
      throw new Error(`Artifact "${artifactId}" not found in store`);
    }
    if (!record.allowedAgentIds.includes(requesterAgentId)) {
      throw new ArtifactAccessDeniedError(artifactId, requesterAgentId);
    }

    const blobAbsPath = path.join(this.storeDir, record.storageRelPath);
    const buf = await fs.readFile(blobAbsPath);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    const actualHash = sha256(bytes);
    if (actualHash !== record.sha256 || bytes.byteLength !== record.sizeBytes) {
      throw new Error(
        `Artifact "${artifactId}" integrity mismatch: expected ${record.sha256} (${record.sizeBytes}B), got ${actualHash} (${bytes.byteLength}B)`,
      );
    }
    return { record, bytes };
  }

  async buildAuthorizedManifestEntries(
    artifactIds: readonly string[],
    requesterAgentId: string,
    targetDir = 'inputs',
  ): Promise<{ entries: Record<string, Entry>; records: ArtifactRecord[] }> {
    const entries: Record<string, Entry> = {};
    const records: ArtifactRecord[] = [];
    for (const artifactId of artifactIds) {
      const { record, bytes } = await this.readAuthorized(artifactId, requesterAgentId);
      const safeName = path.posix.basename(record.name);
      entries[path.posix.join(targetDir, safeName)] = file({ content: bytes });
      records.push(record);
    }
    return { entries, records };
  }
}
