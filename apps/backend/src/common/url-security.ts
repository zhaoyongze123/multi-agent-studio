import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class ModelUrlSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelUrlSecurityError';
  }
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ModelUrlSecurityError(`Invalid model baseUrl: ${rawUrl}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ModelUrlSecurityError(`Unsupported URL scheme: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new ModelUrlSecurityError('Model baseUrl must not contain embedded credentials');
  }
  return trimmed.replace(/\/+$/, '');
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = parts[0]!;
  const b = parts[1]!;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  return false;
}

function isBlockedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    return isBlockedIpv4(normalized.slice(7));
  }
  const version = isIP(normalized);
  if (version === 4) {
    return isBlockedIpv4(normalized);
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    // fc00::/7 (ULA) and fe80::/10 (link-local)
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafeModelBaseUrl(rawUrl: string): Promise<string> {
  const normalized = normalizeBaseUrl(rawUrl);
  const parsed = new URL(normalized);
  const allowLocalMock = process.env.ALLOW_LOCAL_MOCK_LLM_URLS === 'true';

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!allowLocalMock) {
    if (parsed.protocol !== 'https:') {
      throw new ModelUrlSecurityError(
        `Model baseUrl must use https:// in production mode (got ${parsed.protocol})`,
      );
    }
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
      throw new ModelUrlSecurityError(`Blocked local model baseUrl host: ${hostname}`);
    }
    if (isIP(hostname) !== 0) {
      if (isBlockedIp(hostname)) {
        throw new ModelUrlSecurityError(`Blocked private/reserved IP in model baseUrl: ${hostname}`);
      }
      return normalized;
    }
    let resolved: Array<{ address: string }>;
    try {
      resolved = await lookup(hostname, { all: true });
    } catch {
      throw new ModelUrlSecurityError(`Failed to resolve model baseUrl host: ${hostname}`);
    }
    if (resolved.length === 0 || resolved.some((entry) => isBlockedIp(entry.address))) {
      throw new ModelUrlSecurityError(
        `Model baseUrl host resolves to a blocked private/reserved IP: ${hostname}`,
      );
    }
  }
  return normalized;
}

export function resolveProviderApiKey(
  validatedBaseUrl: string,
  explicitApiKey?: string,
): string {
  const customKey = explicitApiKey?.trim();
  if (customKey) {
    return customKey;
  }
  const defaultDeepSeekBase = normalizeBaseUrl(
    process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
  );
  if (validatedBaseUrl === defaultDeepSeekBase) {
    return (process.env.DEEPSEEK_API_KEY || '').trim();
  }
  throw new ModelUrlSecurityError(
    'Custom baseUrl requires an explicit apiKey; server global DEEPSEEK_API_KEY cannot be sent to arbitrary endpoints',
  );
}

export function createSafeModelFetch(): typeof fetch {
  return async (input, init) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    await validateSafeModelBaseUrl(rawUrl);
    return fetch(input, {
      ...init,
      redirect: 'error',
    });
  };
}
