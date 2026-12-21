import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

const COMPRESSIBLE_CONTENT_TYPES = [
  /^text\/(?!event-stream\b)/i,
  /^application\/json\b/i,
  /^application\/javascript\b/i,
  /^application\/xml\b/i,
  /^image\/svg\+xml\b/i,
  /\+json\b/i,
];

function selectEncoding(header: string | string[] | undefined): 'br' | 'gzip' | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header.join(',') : header;
  let brQ = 0;
  let gzipQ = 0;
  for (const part of raw.split(',')) {
    const [enc, ...params] = part.trim().toLowerCase().split(';');
    if (!enc) continue;
    let q = 1;
    for (const p of params) {
      const [k, v] = p.trim().split('=');
      if (k === 'q' && v !== undefined) {
        const parsed = Number(v);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    if (q <= 0) continue;
    if (enc === 'br') brQ = Math.max(brQ, q);
    else if (enc === 'gzip') gzipQ = Math.max(gzipQ, q);
  }
  if (brQ === 0 && gzipQ === 0) return null;
  return brQ >= gzipQ ? 'br' : 'gzip';
}

function isCompressible(contentType: string | number | string[] | undefined): boolean {
  if (!contentType) return false;
  const value = Array.isArray(contentType) ? (contentType[0] ?? '') : String(contentType);
  if (/^text\/event-stream\b/i.test(value)) return false;
  return COMPRESSIBLE_CONTENT_TYPES.some((pattern) => pattern.test(value));
}

/**
 * Brotli/Gzip response compression middleware for the NestJS Express adapter.
 * Bypasses SSE (`text/event-stream`), small responses (< 1024 B), and `no-transform`.
 */
export function createBackendCompressionMiddleware(threshold = 1024) {
  return function backendCompression(req: Request, res: Response, next: NextFunction): void {
    const encoding = selectEncoding(req.headers['accept-encoding']);
    if (!encoding || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }

    const origEnd = res.end.bind(res) as (...args: unknown[]) => Response;
    const origFlushHeaders = res.flushHeaders.bind(res);
    let bypassed = false;

    const bypass = () => {
      bypassed = true;
      res.end = origEnd as typeof res.end;
      res.flushHeaders = origFlushHeaders;
    };

    res.flushHeaders = () => {
      bypass();
      origFlushHeaders();
    };

    res.end = ((chunk?: unknown, encOrCb?: BufferEncoding | (() => void), cb?: () => void) => {
      if (bypassed || res.headersSent) {
        return origEnd(chunk, encOrCb, cb);
      }
      if (
        req.headers['x-no-compression'] ||
        res.getHeader('Content-Encoding') ||
        /\bno-transform\b/i.test(String(res.getHeader('Cache-Control') ?? '')) ||
        res.statusCode === 204 ||
        res.statusCode === 304 ||
        !isCompressible(res.getHeader('Content-Type'))
      ) {
        bypass();
        return origEnd(chunk, encOrCb, cb);
      }

      const chunkEnc = typeof encOrCb === 'string' ? encOrCb : undefined;
      const callback = typeof encOrCb === 'function' ? encOrCb : cb;
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : typeof chunk === 'string'
          ? Buffer.from(chunk, chunkEnc ?? 'utf8')
          : null;

      if (!buf || buf.length < threshold) {
        bypass();
        return origEnd(chunk, encOrCb, cb);
      }

      bypass();
      const existingVary = res.getHeader('Vary');
      if (!existingVary) {
        res.setHeader('Vary', 'Accept-Encoding');
      } else if (!/\baccept-encoding\b/i.test(String(existingVary))) {
        res.setHeader('Vary', `${String(existingVary)}, Accept-Encoding`);
      }
      const etag = res.getHeader('ETag');
      if (typeof etag === 'string' && !etag.startsWith('W/')) {
        res.setHeader('ETag', `W/${etag}`);
      }
      res.setHeader('Content-Encoding', encoding);

      const finish = (err: Error | null, compressed: Buffer) => {
        if (err || !compressed) {
          res.removeHeader('Content-Encoding');
          res.setHeader('Content-Length', buf.length);
          origEnd(buf, callback);
          return;
        }
        res.setHeader('Content-Length', compressed.length);
        origEnd(compressed, callback);
      };

      if (encoding === 'br') {
        zlib.brotliCompress(
          buf,
          { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
          finish,
        );
      } else {
        zlib.gzip(buf, { level: 6 }, finish);
      }
      return res;
    }) as typeof res.end;

    next();
  };
}
