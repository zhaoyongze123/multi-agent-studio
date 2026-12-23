import crypto from 'node:crypto';

const PREFIX = 'enc:v1:';

function deriveKey(): Buffer {
  const raw =
    process.env.STUDIO_SECRET_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    (process.env.NODE_ENV === 'production'
      ? ''
      : 'multi-agent-studio-local-dev-secret');
  if (!raw) {
    throw new Error('STUDIO_SECRET_KEY is required to encrypt model provider credentials');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(PREFIX)) return trimmed;

  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string | null | undefined): string {
  const value = stored?.trim() ?? '';
  if (!value) return '';
  if (!value.startsWith(PREFIX)) {
    // 兼容历史未加密记录
    return value;
  }

  const rest = value.slice(PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload');
  }
  const [ivHex, tagHex, cipherHex] = parts as [string, string, string];
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(cipherHex, 'hex');

  const key = deriveKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
