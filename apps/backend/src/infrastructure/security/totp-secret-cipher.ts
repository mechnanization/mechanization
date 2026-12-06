import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { TotpSecretCipher } from '../../domain/interfaces/platform-auth.interface';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
/** 96 bits, the size GCM is built for. */
const IV_BYTES = 12;

/**
 * The platform operator's TOTP secret at rest: AES-256-GCM under `PLATFORM_TOTP_KEY`
 * (32 bytes, base64; validated by `envSchema`). Stored as
 * `v1:<iv>:<tag>:<ciphertext>`, each part base64url, so a later key or algorithm
 * is a `v2` read beside this one.
 *
 * What it protects against is a copy of the registry: a dump, or the production
 * backup, which holds `public`. With the factor encrypted, such a copy plus a
 * cracked bcrypt hash still does not sign in. It does not help against someone on
 * the server, who holds the key as well (docs/platform-admin-plan.md §4.4). Staff
 * secrets are not encrypted (docs/security.md); this is the operator's alone.
 */
@Injectable()
export class AesTotpSecretCipher implements TotpSecretCipher {
  private readonly key: Buffer | null;

  constructor(config: ConfigService) {
    const encoded = config.get<string>('PLATFORM_TOTP_KEY');
    this.key = encoded ? Buffer.from(encoded, 'base64') : null;
  }

  isConfigured(): boolean {
    return this.key !== null;
  }

  encrypt(secret: string): string {
    const key = this.requireKey();
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join(':');
  }

  decrypt(stored: string): string {
    const key = this.requireKey();
    const parts = stored.split(':');
    if (parts.length !== 4 || parts[0] !== VERSION) throw new Error('Not a stored TOTP secret');
    const [, iv, tag, ciphertext] = parts as [string, string, string, string];
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    // `final` throws when the tag does not match: a changed byte, or another key.
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
  }

  private requireKey(): Buffer {
    if (!this.key) throw new Error('PLATFORM_TOTP_KEY is not set');
    return this.key;
  }
}
