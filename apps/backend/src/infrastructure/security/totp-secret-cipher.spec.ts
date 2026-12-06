import type { ConfigService } from '@nestjs/config';
import { AesTotpSecretCipher } from './totp-secret-cipher';

/** The operator's TOTP secret at rest: only the server's key opens it, and nothing changed since. */
const keyOf = (fill: number) => Buffer.alloc(32, fill).toString('base64');
const cipherWith = (key: string | undefined) =>
  new AesTotpSecretCipher({ get: () => key } as unknown as ConfigService);

const SECRET = 'JBSWY3DPEHPK3PXP';

describe('AesTotpSecretCipher', () => {
  const cipher = cipherWith(keyOf(1));

  it('reads back what it stored, in the v1 shape, never the secret in clear', () => {
    const stored = cipher.encrypt(SECRET);
    expect(stored).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    expect(stored).not.toContain(SECRET);
    expect(cipher.decrypt(stored)).toBe(SECRET);
  });

  it('stores the same secret differently each time (a fresh IV)', () => {
    expect(cipher.encrypt(SECRET)).not.toBe(cipher.encrypt(SECRET));
  });

  it('refuses a stored value changed by one character', () => {
    const stored = cipher.encrypt(SECRET);
    const parts = stored.split(':');
    const last = parts[3]!;
    parts[3] = (last[0] === 'A' ? 'B' : 'A') + last.slice(1);
    expect(() => cipher.decrypt(parts.join(':'))).toThrow();
  });

  it('refuses a value stored under another key', () => {
    expect(() => cipherWith(keyOf(2)).decrypt(cipher.encrypt(SECRET))).toThrow();
  });

  it('refuses a value it did not produce', () => {
    expect(() => cipher.decrypt(SECRET)).toThrow(/Not a stored TOTP secret/);
    expect(() => cipher.decrypt('v2:a:b:c')).toThrow(/Not a stored TOTP secret/);
  });

  it('says it is off, and encrypts nothing, without a key', () => {
    const off = cipherWith(undefined);
    expect(off.isConfigured()).toBe(false);
    expect(() => off.encrypt(SECRET)).toThrow(/PLATFORM_TOTP_KEY/);
  });
});
