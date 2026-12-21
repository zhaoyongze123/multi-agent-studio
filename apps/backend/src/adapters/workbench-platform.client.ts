import crypto from 'node:crypto';
import { Inject, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import type { AgentUsageMetrics } from '@studio/agent-protocol';

export const WORKBENCH_PLATFORM_OPTIONS = Symbol('WORKBENCH_PLATFORM_OPTIONS');

export interface WorkbenchSdkLike {
  getApplicationToken(params: {
    audience: string;
    scopes: string[];
  }): Promise<{ accessToken: string }>;
  publishContract?(
    document: Record<string, unknown>,
    version: string,
    expectedRevision: string | null,
  ): Promise<string>;
  verifyGatewayRequest?(
    headers: Record<string, string | string[] | undefined>,
    requirements: { action: string; method: string; requiredScopes?: string[] },
  ): Promise<{ verified?: boolean; actor?: Record<string, unknown> } | Record<string, unknown>>;
}

export interface WorkbenchPlatformClientOptions {
  origin?: string;
  accessToken?: string;
  gatewaySharedSecret?: string;
  allowDevUnsignedGateway?: boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  sdk?: WorkbenchSdkLike;
}

export interface WorkbenchChatAttachmentDto {
  fileName: string;
  url: string;
}

export interface WorkbenchChatRequest {
  message: string;
  conversationId?: string;
  requestId?: string;
  modelId?: string;
  attachments?: WorkbenchChatAttachmentDto[];
}

export interface WorkbenchAcceptedVO {
  conversationId: string;
  runId: string;
  status: string;
  resultUrl: string;
  streamUrl: string;
}

export interface WorkbenchDialogueUsageVO {
  inputTokens: string | null;
  outputTokens: string | null;
  totalTokens: string | null;
  cacheReadTokens: string | null;
  cacheWriteTokens: string | null;
  cachedTokens: string | null;
  modelCredits: string | null;
  toolCredits: string | null;
  credits: string | null;
  partial: boolean;
}

export interface WorkbenchResultVO {
  conversationId: string;
  runId: string;
  status: string;
  answer: string;
  modelId: string | null;
  modelName: string | null;
  agentVersion: string;
  interactionRequired: boolean;
  runUsage?: WorkbenchDialogueUsageVO;
  conversationUsage?: WorkbenchDialogueUsageVO;
}

export type WorkbenchSseEvent =
  | {
      type: 'run.snapshot';
      runId: string;
      status: string;
      answer?: string;
      interactionRequired?: boolean;
    }
  | {
      type: 'message.delta';
      runId: string;
      messageId: string;
      delta: string;
    }
  | {
      type: 'message.segment.completed';
      runId: string;
      messageId: string;
      content: string;
    }
  | {
      type: 'interaction.requested';
      runId: string;
      interactionRequired: boolean;
    }
  | {
      type: 'run.completed';
      runId: string;
      status: 'completed';
    }
  | {
      type: 'run.failed';
      runId: string;
      status: 'failed';
    }
  | {
      type: 'run.cancelled';
      runId: string;
      status: 'cancelled';
    };

export interface WorkbenchCatalogEntry {
  agentCode: string;
  name: string;
  description?: string;
  capabilities?: string[];
  model?: string;
  tags?: string[];
}

export class WorkbenchConflictError extends Error {
  readonly statusCode = 409;
  readonly code?: number;

  constructor(message: string, code?: number) {
    super(message);
    this.name = 'WorkbenchConflictError';
    this.code = code;
  }
}

export class WorkbenchApiError extends Error {
  readonly statusCode: number;
  readonly code?: number;

  constructor(message: string, statusCode: number, code?: number) {
    super(message);
    this.name = 'WorkbenchApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const ACTIVE_RUN_STATUSES = new Set([
  'queued',
  'streaming',
  'recovering',
  'paused',
  'waiting_human',
]);

const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);

const FORBIDDEN_GATEWAY_AUTH_HEADERS = [
  'authorization',
  'cookie',
  'x-workbench-token',
  'x-workbench-user-assertion',
];

function getSingleHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== lower) continue;
    if (Array.isArray(v)) return v[0]?.trim() || undefined;
    return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
  }
  return undefined;
}

export function toDeterministicUuidV4(seed: string): string {
  const hash = crypto.createHash('sha256').update(seed).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  // RFC 4122 version 4 & variant 10xx
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function isUuidV4(value: string | null | undefined): value is string {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );
}

export function parseWorkbenchUsage(
  vo?: WorkbenchDialogueUsageVO | null,
  modelName?: string | null,
): AgentUsageMetrics | undefined {
  if (!vo) return undefined;
  const toNum = (raw: string | null | undefined): number | null => {
    if (typeof raw !== 'string' || raw.trim().length === 0) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const inputTokens = toNum(vo.inputTokens);
  const outputTokens = toNum(vo.outputTokens);
  const totalTokens = toNum(vo.totalTokens);
  const cachedTokens = toNum(vo.cachedTokens ?? vo.cacheReadTokens);
  const credits = toNum(vo.credits);

  if (
    inputTokens === null &&
    outputTokens === null &&
    totalTokens === null &&
    cachedTokens === null &&
    credits === null
  ) {
    return undefined;
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens:
      totalTokens ??
      (inputTokens !== null || outputTokens !== null
        ? (inputTokens ?? 0) + (outputTokens ?? 0)
        : null),
    cachedTokens,
    credits,
    partial: Boolean(vo.partial),
    ...(modelName ? { modelName } : {}),
  };
}

export function parseConfiguredWorkbenchCatalog(
  env: NodeJS.ProcessEnv = process.env,
): WorkbenchCatalogEntry[] {
  const entries = new Map<string, WorkbenchCatalogEntry>();

  const rawJson = env.WORKBENCH_AGENT_CATALOG_JSON?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== 'object') continue;
          const record = item as Record<string, unknown>;
          const agentCode =
            typeof record.agentCode === 'string' ? record.agentCode.trim() : '';
          if (!agentCode) continue;
          entries.set(agentCode, {
            agentCode,
            name:
              typeof record.name === 'string' && record.name.trim().length > 0
                ? record.name.trim()
                : agentCode,
            description:
              typeof record.description === 'string' ? record.description.trim() : undefined,
            capabilities: Array.isArray(record.capabilities)
              ? record.capabilities.filter((c): c is string => typeof c === 'string')
              : undefined,
            model: typeof record.model === 'string' ? record.model.trim() : undefined,
            tags: Array.isArray(record.tags)
              ? record.tags.filter((t): t is string => typeof t === 'string')
              : undefined,
          });
        }
      }
    } catch {
      // Ignore malformed WORKBENCH_AGENT_CATALOG_JSON
    }
  }

  const rawCodes = env.WORKBENCH_AGENT_CODES?.trim();
  if (rawCodes) {
    for (const code of rawCodes.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!entries.has(code)) {
        entries.set(code, {
          agentCode: code,
          name: code,
        });
      }
    }
  }

  return Array.from(entries.values());
}

@Injectable()
export class WorkbenchPlatformClient {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetchImpl: typeof fetch;
  private readonly explicitOrigin?: string;
  private readonly explicitAccessToken?: string;
  private readonly explicitGatewaySecret?: string;
  private readonly allowDevUnsignedGateway?: boolean;
  private readonly sdk?: WorkbenchSdkLike;

  constructor(
    @Optional()
    @Inject(WORKBENCH_PLATFORM_OPTIONS)
    options?: WorkbenchPlatformClientOptions,
  ) {
    this.env = options?.env ?? process.env;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.explicitOrigin = options?.origin;
    this.explicitAccessToken = options?.accessToken;
    this.explicitGatewaySecret = options?.gatewaySharedSecret;
    this.allowDevUnsignedGateway = options?.allowDevUnsignedGateway;
    this.sdk = options?.sdk;
  }

  getOrigin(): string | null {
    const raw = (this.explicitOrigin ?? this.env.WORKBENCH_ORIGIN ?? '').trim();
    if (!raw) return null;
    try {
      return new URL(raw).origin;
    } catch {
      return null;
    }
  }

  getStatus(): {
    configured: boolean;
    origin: string | null;
    hasCredentials: boolean;
    catalogCount: number;
    detail: string;
  } {
    const origin = this.getOrigin();
    const hasCredentials = Boolean(
      this.sdk || (this.explicitAccessToken ?? this.env.WORKBENCH_ACCESS_TOKEN ?? '').trim(),
    );
    const catalogCount = parseConfiguredWorkbenchCatalog(this.env).length;

    if (!origin) {
      return {
        configured: false,
        origin: null,
        hasCredentials,
        catalogCount,
        detail: '未配置 WORKBENCH_ORIGIN，尚未连接 Workbench 生产平台',
      };
    }
    if (!hasCredentials) {
      return {
        configured: true,
        origin,
        hasCredentials: false,
        catalogCount,
        detail: `已配置源站 ${origin}，但缺少应用令牌（WORKBENCH_ACCESS_TOKEN / SDK）`,
      };
    }
    if (catalogCount === 0) {
      return {
        configured: true,
        origin,
        hasCredentials: true,
        catalogCount: 0,
        detail: `已连接 ${origin}（入口 A 就绪），待配置应用绑定的 WORKBENCH_AGENT_CATALOG_JSON / WORKBENCH_AGENT_CODES`,
      };
    }
    return {
      configured: true,
      origin,
      hasCredentials: true,
      catalogCount,
      detail: `已连接 Workbench ${origin}（入口 A 就绪，已配置 ${catalogCount} 个授权 Agent）`,
    };
  }

  assertConfigured(): string {
    const origin = this.getOrigin();
    if (!origin) {
      throw new Error(
        'Workbench platform is not configured: set valid WORKBENCH_ORIGIN URL.',
      );
    }
    return origin;
  }

  assertSameOrigin(targetUrl: string): URL {
    const origin = this.assertConfigured();
    const resolved = new URL(targetUrl, origin);
    if (resolved.origin !== origin) {
      throw new Error(`unexpected stream/result origin: ${resolved.origin}`);
    }
    return resolved;
  }

  async getApplicationAccessToken(): Promise<string> {
    if (this.sdk) {
      const { accessToken } = await this.sdk.getApplicationToken({
        audience: 'workbench',
        scopes: ['agents.invoke'],
      });
      if (!accessToken?.trim()) {
        throw new Error('Workbench SDK returned an empty application access token.');
      }
      return accessToken.trim();
    }

    const token = (this.explicitAccessToken ?? this.env.WORKBENCH_ACCESS_TOKEN ?? '').trim();
    if (!token) {
      throw new Error(
        'Missing Workbench application access token (configure WORKBENCH_ACCESS_TOKEN or SDK).',
      );
    }
    return token;
  }

  private async parseEnvelope<T>(res: Response): Promise<T> {
    let payload: { code?: number; message?: string; data?: T };
    try {
      payload = (await res.json()) as { code?: number; message?: string; data?: T };
    } catch {
      throw new WorkbenchApiError(
        `Workbench returned non-JSON response (HTTP ${res.status})`,
        res.status,
      );
    }

    if (res.status === 409) {
      throw new WorkbenchConflictError(
        payload?.message || 'Workbench agent conflict (409)',
        payload?.code,
      );
    }

    if (!res.ok || payload?.code !== 0 || payload.data === undefined) {
      throw new WorkbenchApiError(
        payload?.message || `Workbench API error (HTTP ${res.status})`,
        res.status,
        payload?.code,
      );
    }

    return payload.data;
  }

  async chat(
    agentCode: string,
    body: WorkbenchChatRequest,
    signal?: AbortSignal,
  ): Promise<WorkbenchAcceptedVO> {
    const origin = this.assertConfigured();
    const token = await this.getApplicationAccessToken();
    const url = new URL(
      `/basilcraw/api/application/v1/agents/${encodeURIComponent(agentCode)}/chat`,
      origin,
    );

    const sanitizedBody: WorkbenchChatRequest = {
      message: body.message,
      ...(body.conversationId ? { conversationId: body.conversationId } : {}),
      ...(body.requestId ? { requestId: body.requestId } : {}),
      ...(body.modelId ? { modelId: body.modelId } : {}),
      ...(body.attachments && body.attachments.length > 0
        ? { attachments: body.attachments }
        : {}),
    };

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(sanitizedBody),
      signal,
    });

    return this.parseEnvelope<WorkbenchAcceptedVO>(res);
  }

  async getRunResult(resultUrl: string, signal?: AbortSignal): Promise<WorkbenchResultVO> {
    const resolved = this.assertSameOrigin(resultUrl);
    const token = await this.getApplicationAccessToken();
    const res = await this.fetchImpl(resolved, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal,
    });
    return this.parseEnvelope<WorkbenchResultVO>(res);
  }

  async streamAndCalibrate(params: {
    accepted: WorkbenchAcceptedVO;
    onDelta?: (text: string) => Promise<void> | void;
    onStatus?: (status: string) => Promise<void> | void;
    signal?: AbortSignal;
    maxReconnects?: number;
  }): Promise<{ result: WorkbenchResultVO; interactionRequired: boolean }> {
    const streamUrl = this.assertSameOrigin(params.accepted.streamUrl);
    const maxReconnects = params.maxReconnects ?? 3;
    let interactionRequired = false;
    let terminalStatus: string | null = null;
    let baseline = '';
    const segmentsByMessageId = new Map<string, string>();

    const consumeOnce = async (): Promise<void> => {
      const token = await this.getApplicationAccessToken();
      const res = await this.fetchImpl(streamUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
        },
        signal: params.signal,
      });

      if (!res.ok || !res.body) {
        throw new WorkbenchApiError(
          `Workbench SSE stream unavailable (HTTP ${res.status})`,
          res.status,
        );
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      const processFrame = async (rawFrame: string): Promise<boolean> => {
        const lines = rawFrame.split(/\r?\n/);
        const dataLines: string[] = [];
        for (const line of lines) {
          if (!line || line.startsWith(':')) continue;
          if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length === 0) return false;

        let parsed: WorkbenchSseEvent;
        try {
          parsed = JSON.parse(dataLines.join('\n')) as WorkbenchSseEvent;
        } catch {
          return false;
        }

        switch (parsed.type) {
          case 'run.snapshot': {
            baseline = parsed.answer ?? '';
            segmentsByMessageId.clear();
            if (parsed.interactionRequired) {
              interactionRequired = true;
            }
            if (parsed.status) {
              await params.onStatus?.(parsed.status);
            }
            if (TERMINAL_RUN_STATUSES.has(parsed.status)) {
              terminalStatus = parsed.status;
              return true;
            }
            return false;
          }
          case 'message.delta': {
            if (!parsed.delta) return false;
            const prev = segmentsByMessageId.get(parsed.messageId) ?? '';
            segmentsByMessageId.set(parsed.messageId, prev + parsed.delta);
            await params.onDelta?.(parsed.delta);
            return false;
          }
          case 'message.segment.completed': {
            const prev = segmentsByMessageId.get(parsed.messageId) ?? '';
            const content = parsed.content ?? '';
            if (content.startsWith(prev) && content.length > prev.length) {
              await params.onDelta?.(content.slice(prev.length));
            } else if (!prev && content && !baseline.endsWith(content)) {
              await params.onDelta?.(content);
            }
            segmentsByMessageId.set(parsed.messageId, content);
            return false;
          }
          case 'interaction.requested': {
            if (parsed.interactionRequired) {
              interactionRequired = true;
            }
            return false;
          }
          case 'run.completed':
          case 'run.failed':
          case 'run.cancelled': {
            terminalStatus = parsed.status;
            await params.onStatus?.(parsed.status);
            return true;
          }
          default:
            return false;
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split(/\r?\n\r?\n/);
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const finished = await processFrame(frame);
            if (finished) return;
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          await processFrame(buffer);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    };

    for (let attempt = 0; attempt <= maxReconnects; attempt++) {
      await consumeOnce();
      const calibrated = await this.getRunResult(params.accepted.resultUrl, params.signal);
      if (calibrated.interactionRequired) {
        interactionRequired = true;
      }

      if (
        terminalStatus !== null ||
        TERMINAL_RUN_STATUSES.has(calibrated.status) ||
        !ACTIVE_RUN_STATUSES.has(calibrated.status) ||
        calibrated.status === 'waiting_human' ||
        params.signal?.aborted ||
        attempt === maxReconnects
      ) {
        return { result: calibrated, interactionRequired };
      }

      const delayMs = Math.min(300 * 2 ** attempt, 2400);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, delayMs);
        params.signal?.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            reject(params.signal?.reason ?? new Error('Aborted'));
          },
          { once: true },
        );
      });
    }

    const finalResult = await this.getRunResult(params.accepted.resultUrl, params.signal);
    return {
      result: finalResult,
      interactionRequired: interactionRequired || Boolean(finalResult.interactionRequired),
    };
  }

  async publishContract(
    document: Record<string, unknown>,
    version: string,
    expectedRevision: string | null,
  ): Promise<{ revision: string }> {
    if (this.sdk?.publishContract) {
      const revision = await this.sdk.publishContract(document, version, expectedRevision);
      return { revision };
    }

    const origin = this.assertConfigured();
    const token = await this.getApplicationAccessToken();
    const url = new URL('/basilcraw/api/application/contracts', origin);

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        document,
        version,
        expectedRevision,
      }),
    });

    const data = await this.parseEnvelope<{ revision?: string } | string>(res);
    const revision =
      typeof data === 'string' ? data : (data?.revision ?? version);
    return { revision };
  }

  async verifyGatewayRequest(
    headers: Record<string, string | string[] | undefined>,
    requirements: { action: string; method: string; requiredScopes?: string[] },
  ): Promise<{
    verified: boolean;
    actorHeader: string;
    actorPayload: Record<string, unknown>;
  }> {
    for (const forbidden of FORBIDDEN_GATEWAY_AUTH_HEADERS) {
      if (getSingleHeader(headers, forbidden)) {
        throw new UnauthorizedException(
          `Gateway request rejected: forbidden mixed credential header "${forbidden}"`,
        );
      }
    }

    const actorHeader = getSingleHeader(headers, 'x-workbench-gateway-actor');
    if (!actorHeader) {
      throw new UnauthorizedException('Missing X-Workbench-Gateway-Actor header');
    }

    if (this.sdk?.verifyGatewayRequest) {
      const verified = await this.sdk.verifyGatewayRequest(headers, requirements);
      return {
        verified: true,
        actorHeader,
        actorPayload:
          verified && typeof verified === 'object' ? verified : { raw: actorHeader },
      };
    }

    const secret = (
      this.explicitGatewaySecret ??
      this.env.WORKBENCH_GATEWAY_SHARED_SECRET ??
      ''
    ).trim();

    if (secret) {
      const signature = getSingleHeader(headers, 'x-workbench-gateway-signature');
      if (!signature) {
        throw new UnauthorizedException('Missing X-Workbench-Gateway-Signature header');
      }
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${requirements.method.toUpperCase()}:${requirements.action}:${actorHeader}`)
        .digest('hex');
      const sigBuf = Buffer.from(signature, 'utf8');
      const expBuf = Buffer.from(expected, 'utf8');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        throw new UnauthorizedException('Invalid X-Workbench-Gateway-Signature');
      }
      return {
        verified: true,
        actorHeader,
        actorPayload: this.decodeActorHeader(actorHeader),
      };
    }

    const allowUnsigned =
      this.allowDevUnsignedGateway ??
      (this.env.NODE_ENV !== 'production' &&
        this.env.WORKBENCH_GATEWAY_ALLOW_DEV_UNSIGNED === 'true');

    if (!allowUnsigned) {
      throw new UnauthorizedException(
        'Gateway verification requires Workbench SDK or WORKBENCH_GATEWAY_SHARED_SECRET',
      );
    }

    return {
      verified: true,
      actorHeader,
      actorPayload: this.decodeActorHeader(actorHeader),
    };
  }

  private decodeActorHeader(raw: string): Record<string, unknown> {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try base64url json
    }
    try {
      const decoded = Buffer.from(raw, 'base64url').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // fallback
    }
    return { subject: raw };
  }
}
