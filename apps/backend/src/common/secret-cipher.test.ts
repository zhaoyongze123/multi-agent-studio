import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secret-cipher.js';

describe('secret-cipher', () => {
  it('encrypts and decrypts secrets round-trip with unique IVs', () => {
    const plain = 'sk-test-secret-123456';
    const enc1 = encryptSecret(plain);
    const enc2 = encryptSecret(plain);

    expect(enc1).toMatch(/^enc:v1:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);
    expect(enc1).not.toBe(plain);
    expect(enc1).not.toBe(enc2);
    expect(decryptSecret(enc1)).toBe(plain);
    expect(decryptSecret(enc2)).toBe(plain);
  });

  it('rejects tampered ciphertext via GCM auth tag', () => {
    const enc = encryptSecret('sk-tamper-check');
    const parts = enc.split(':');
    const last = parts[4]!;
    const flipped = (last[0] === '0' ? '1' : '0') + last.slice(1);
    parts[4] = flipped;

    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('returns legacy unprefixed plaintext as-is', () => {
    expect(decryptSecret('legacy-plain-key')).toBe('legacy-plain-key');
    expect(decryptSecret(null)).toBe('');
  });
});
