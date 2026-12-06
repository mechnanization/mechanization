import type { ConfigService } from '@nestjs/config';
import { authenticator } from 'otplib';
import { AesTotpSecretCipher } from '../infrastructure/security/totp-secret-cipher';
import { OtplibTotpService } from '../infrastructure/security/totp.service';
import {
  OPERATOR_PASSWORD_MIN_LENGTH,
  OperatorStore,
  OperatorTerminal,
  parseOperatorArgs,
  runOperatorCommand,
} from './create-platform-operator';

/**
 * The operator CLI's promises (docs/platform-admin-plan.md §4.4): nothing is written
 * before a correct code, the secret is never stored in clear, a reset ends every
 * session, and no audit row carries what was typed.
 */
const NOW = new Date('2026-12-04T10:00:00Z');
const PASSWORD = 'correct horse battery';
const cipher = new AesTotpSecretCipher({ get: () => Buffer.alloc(32, 5).toString('base64') } as unknown as ConfigService);

function memoryStore(seed?: { id: string; emailNormalized: string }) {
  const rows = new Map<string, Record<string, unknown>>();
  if (seed) rows.set(seed.id, { ...seed, disabledAt: null, tokenVersion: 0, totpSecret: 'old', lastTotpStep: 9, totpFailedAttempts: 2 });
  const audits: { action: string; operatorId: string }[] = [];
  const store: OperatorStore = {
    findByEmail: async (emailNormalized) => {
      const row = [...rows.values()].find((candidate) => candidate.emailNormalized === emailNormalized);
      return row ? { id: row.id as string, disabledAt: (row.disabledAt as Date | null) ?? null } : null;
    },
    create: async (row) => {
      rows.set('new-operator', { ...row, id: 'new-operator', tokenVersion: 0, disabledAt: null });
      return { id: 'new-operator' };
    },
    replaceFactor: async (id, totpSecret, confirmedAt) => {
      const row = rows.get(id)!;
      Object.assign(row, { totpSecret, totpConfirmedAt: confirmedAt, lastTotpStep: null, totpFailedAttempts: 0, totpLockedUntil: null });
      row.tokenVersion = (row.tokenVersion as number) + 1;
    },
    setPassword: async (id, passwordHash) => {
      const row = rows.get(id)!;
      Object.assign(row, { passwordHash, tokenVersion: (row.tokenVersion as number) + 1 });
    },
    setDisabled: async (id, disabledAt) => {
      const row = rows.get(id)!;
      Object.assign(row, { disabledAt, tokenVersion: (row.tokenVersion as number) + (disabledAt ? 1 : 0) });
    },
    audit: async (action, operatorId) => void audits.push({ action, operatorId }),
  };
  return { store, rows, audits };
}

/** A terminal that answers from a script and keeps what it was told; the secret is read off the otpauth line. */
function scriptedTerminal(answers: { hidden: string[]; codes: (secret: string) => string[] }) {
  const said: string[] = [];
  let secret = '';
  let codes: string[] | null = null;
  const terminal: OperatorTerminal = {
    askHidden: async () => answers.hidden.shift() ?? '',
    ask: async () => {
      codes ??= answers.codes(secret);
      return codes.shift() ?? '';
    },
    say: (line) => {
      said.push(line);
      secret = line.match(/secret=([A-Z2-7]+)/)?.[1] ?? secret;
    },
  };
  return { terminal, said };
}

const tools = { hasher: { hash: async (p: string) => `h:${p}`, verify: async () => false }, totp: new OtplibTotpService(), cipher, now: () => NOW };
const codeFor = (secret: string) => {
  const generator = authenticator.clone();
  generator.options = { epoch: NOW.getTime() };
  return generator.generate(secret);
};

describe('platform:create-operator', () => {
  it('creates the operator only after a correct code, with the secret encrypted and nothing typed in the audit', async () => {
    const { store, rows, audits } = memoryStore();
    const { terminal, said } = scriptedTerminal({ hidden: [PASSWORD, PASSWORD], codes: (secret) => ['000000', codeFor(secret)] });

    await runOperatorCommand({ command: 'create', email: 'Ops@Example.org', name: 'Operator' }, store, terminal, tools);

    const row = rows.get('new-operator')!;
    const secret = said.join('\n').match(/secret=([A-Z2-7]+)/)![1]!;
    expect(row).toMatchObject({ email: 'Ops@Example.org', emailNormalized: 'ops@example.org', passwordHash: `h:${PASSWORD}`, totpConfirmedAt: NOW });
    expect(row.totpSecret).not.toContain(secret);
    expect(cipher.decrypt(row.totpSecret as string)).toBe(secret);
    expect(audits).toEqual([{ action: 'platform.operator.created', operatorId: 'new-operator' }]);
  });

  it('writes nothing when no code is right', async () => {
    const { store, rows, audits } = memoryStore();
    const { terminal } = scriptedTerminal({ hidden: [PASSWORD, PASSWORD], codes: () => ['000000', '111111', '222222'] });

    await expect(runOperatorCommand({ command: 'create', email: 'ops@example.org', name: 'Operator' }, store, terminal, tools)).rejects.toThrow(
      /nothing was written/,
    );
    expect(rows.size).toBe(0);
    expect(audits).toEqual([]);
  });

  it('refuses a short password, and two that differ, before any secret is made', async () => {
    for (const hidden of [['x'.repeat(OPERATOR_PASSWORD_MIN_LENGTH - 1)], [PASSWORD, `${PASSWORD}!`]]) {
      const { store, rows } = memoryStore();
      const { terminal, said } = scriptedTerminal({ hidden, codes: () => [] });
      await expect(runOperatorCommand({ command: 'create', email: 'ops@example.org', name: 'Operator' }, store, terminal, tools)).rejects.toThrow();
      expect(rows.size).toBe(0);
      expect(said.join('\n')).not.toMatch(/otpauth/);
    }
  });

  it('refuses a second operator with the same email, whatever its case', async () => {
    const { store } = memoryStore({ id: 'op-1', emailNormalized: 'ops@example.org' });
    const { terminal } = scriptedTerminal({ hidden: [PASSWORD, PASSWORD], codes: () => [] });
    await expect(runOperatorCommand({ command: 'create', email: 'OPS@example.org', name: 'Operator' }, store, terminal, tools)).rejects.toThrow(
      /already exists/,
    );
  });

  it('re-enrols: the new factor replaces the old only after its code, clears the replay step and lockout, and ends every session', async () => {
    const { store, rows, audits } = memoryStore({ id: 'op-1', emailNormalized: 'ops@example.org' });
    const { terminal, said } = scriptedTerminal({ hidden: [], codes: (secret) => [codeFor(secret)] });

    await runOperatorCommand({ command: 'reset-totp', email: 'ops@example.org' }, store, terminal, tools);

    const secret = said.join('\n').match(/secret=([A-Z2-7]+)/)![1]!;
    expect(cipher.decrypt(rows.get('op-1')!.totpSecret as string)).toBe(secret);
    expect(rows.get('op-1')).toMatchObject({ lastTotpStep: null, totpFailedAttempts: 0, totpLockedUntil: null, tokenVersion: 1 });
    expect(audits).toEqual([{ action: 'platform.operator.totp_reset', operatorId: 'op-1' }]);
  });

  it('leaves the old factor in place when the re-enrolment gets no right code', async () => {
    const { store, rows } = memoryStore({ id: 'op-1', emailNormalized: 'ops@example.org' });
    const { terminal } = scriptedTerminal({ hidden: [], codes: () => ['000000', '111111', '222222'] });
    await expect(runOperatorCommand({ command: 'reset-totp', email: 'ops@example.org' }, store, terminal, tools)).rejects.toThrow();
    expect(rows.get('op-1')).toMatchObject({ totpSecret: 'old', tokenVersion: 0 });
  });

  it('changes a password, and disables, each ending every session', async () => {
    const { store, rows, audits } = memoryStore({ id: 'op-1', emailNormalized: 'ops@example.org' });
    await runOperatorCommand({ command: 'reset-password', email: 'ops@example.org' }, store, scriptedTerminal({ hidden: [PASSWORD, PASSWORD], codes: () => [] }).terminal, tools);
    await runOperatorCommand({ command: 'disable', email: 'ops@example.org' }, store, scriptedTerminal({ hidden: [], codes: () => [] }).terminal, tools);

    expect(rows.get('op-1')).toMatchObject({ passwordHash: `h:${PASSWORD}`, disabledAt: NOW, tokenVersion: 2 });
    expect(audits.map((entry) => entry.action)).toEqual(['platform.operator.password_reset', 'platform.operator.disabled']);
    expect(JSON.stringify(audits)).not.toContain(PASSWORD);
  });

  it('refuses to run without the key, and names an operator that does not exist', async () => {
    const off = { ...tools, cipher: new AesTotpSecretCipher({ get: () => undefined } as unknown as ConfigService) };
    const { terminal } = scriptedTerminal({ hidden: [], codes: () => [] });
    await expect(runOperatorCommand({ command: 'disable', email: 'ops@example.org' }, memoryStore().store, terminal, off)).rejects.toThrow(
      /PLATFORM_TOTP_KEY/,
    );
    await expect(runOperatorCommand({ command: 'disable', email: 'ops@example.org' }, memoryStore().store, terminal, tools)).rejects.toThrow(
      /No operator/,
    );
  });
});

describe('parseOperatorArgs', () => {
  it('reads a creation and each other act', () => {
    expect(parseOperatorArgs(['--email', ' ops@example.org ', '--name', 'Operator'])).toEqual({ command: 'create', email: 'ops@example.org', name: 'Operator' });
    expect(parseOperatorArgs(['--email', 'ops@example.org', '--reset-totp'])).toEqual({ command: 'reset-totp', email: 'ops@example.org' });
  });

  it.each([
    [['--name', 'Operator']],
    [['--email', 'not-an-email', '--name', 'Operator']],
    [['--email', 'ops@example.org']],
    [['--email', 'ops@example.org', '--disable', '--enable']],
  ])('refuses %j', (argv) => {
    expect(() => parseOperatorArgs(argv)).toThrow();
  });
});
