import path from 'node:path';
import os from 'node:os';

export type NativeSandboxMode = 'docker' | 'unix-local';

export interface NativeSandboxPolicyConfig {
  mode: NativeSandboxMode;
  dockerImage: string;
  networkMode: 'none';
  maxTimeoutMs: number;
  maxOutputBytes: number;
  maxConcurrentSessions: number;
  workspaceBaseDir: string;
  maxMemoryMb: number;
  maxCpus: number;
  pidsLimit: number;
  runAsNonRoot: boolean;
}

const DEFAULT_MAX_OUTPUT_BYTES = 20 * 1024 * 1024;
const DEFAULT_MAX_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_CONCURRENT_SESSIONS = 8;
const DEFAULT_MAX_MEMORY_MB = 512;
const DEFAULT_MAX_CPUS = 1;
const DEFAULT_PIDS_LIMIT = 128;

const SENSITIVE_ENV_PATTERNS = [
  /KEY$/i,
  /SECRET$/i,
  /TOKEN$/i,
  /PASSWORD$/i,
  /CREDENTIAL/i,
  /^DATABASE_URL$/i,
  /^DBOS_/i,
  /^AWS_/i,
];

export function resolveSandboxPolicy(
  env: NodeJS.ProcessEnv = process.env,
): NativeSandboxPolicyConfig {
  const rawMode = env.NATIVE_SANDBOX_MODE?.trim().toLowerCase();
  const mode: NativeSandboxMode = rawMode === 'unix-local' ? 'unix-local' : 'docker';
  const dockerImage = env.NATIVE_SANDBOX_DOCKER_IMAGE?.trim() || 'python:3.14-slim';
  const workspaceBaseDir =
    env.NATIVE_SANDBOX_WORKSPACE_DIR?.trim() ||
    path.join(os.tmpdir(), 'multi-agent-studio-sandboxes');

  const maxConcurrentRaw = Number(env.NATIVE_SANDBOX_MAX_CONCURRENT);
  const maxConcurrentSessions =
    Number.isFinite(maxConcurrentRaw) && maxConcurrentRaw >= 1
      ? Math.floor(maxConcurrentRaw)
      : DEFAULT_MAX_CONCURRENT_SESSIONS;

  const maxTimeoutRaw = Number(env.NATIVE_SANDBOX_MAX_TIMEOUT_MS);
  const maxTimeoutMs =
    Number.isFinite(maxTimeoutRaw) && maxTimeoutRaw >= 1_000
      ? Math.floor(maxTimeoutRaw)
      : DEFAULT_MAX_TIMEOUT_MS;

  return {
    mode,
    dockerImage,
    networkMode: 'none',
    maxTimeoutMs,
    maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    maxConcurrentSessions,
    workspaceBaseDir,
    maxMemoryMb: DEFAULT_MAX_MEMORY_MB,
    maxCpus: DEFAULT_MAX_CPUS,
    pidsLimit: DEFAULT_PIDS_LIMIT,
    runAsNonRoot: true,
  };
}

export function buildContainerSecurityLabels(
  policy: NativeSandboxPolicyConfig,
  runId: string,
): Record<string, string> {
  return {
    'studio.run_id': runId,
    'studio.network_mode': policy.networkMode,
    'studio.max_memory_mb': String(policy.maxMemoryMb),
    'studio.max_cpus': String(policy.maxCpus),
    'studio.pids_limit': String(policy.pidsLimit),
    'studio.run_as_non_root': String(policy.runAsNonRoot),
  };
}

export function assertSafeWorkspaceRelativePath(relPath: string): string {
  const trimmed = relPath.trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error(`Invalid workspace relative path: "${relPath}"`);
  }
  if (path.posix.isAbsolute(trimmed) || path.win32.isAbsolute(trimmed)) {
    throw new Error(`Absolute path is forbidden in sandbox workspace: "${relPath}"`);
  }
  const normalized = path.posix.normalize(trimmed.replaceAll('\\', '/'));
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    throw new Error(`Path traversal is forbidden in sandbox workspace: "${relPath}"`);
  }
  return normalized;
}

export function scrubSensitiveEnv(
  env: Readonly<Record<string, string>>,
): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (SENSITIVE_ENV_PATTERNS.some((pattern) => pattern.test(key))) {
      continue;
    }
    safe[key] = value;
  }
  return safe;
}
