/**
 * The System Admin console's operators, from the server's terminal
 * (docs/platform-admin-plan.md §4.4, decision P1). The web has no enrolment,
 * password or operator-management route: this is the only way in.
 *
 *   pnpm platform:create-operator --email ops@example.org --name "Operator"
 *   pnpm platform:create-operator --email ops@example.org --reset-totp
 *   pnpm platform:create-operator --email ops@example.org --reset-password
 *   pnpm platform:create-operator --email ops@example.org --disable | --enable
 *
 * On the production box there is no `ts-node` (a release installs runtime packages
 * only): run the compiled script from the live release, which reads its `.env` there:
 * `cd /var/www/municipality-app-releases/current/apps/backend && node dist/scripts/create-platform-operator.js …`
 * (plan §11.5).
 *
 * - **Create** asks for the password twice without echo, makes the TOTP secret,
 *   prints the `otpauth://` address once, and writes the operator **only after a
 *   correct code**: an operator never exists without a confirmed factor.
 * - **--reset-totp** is the same enrolment for an existing operator: a new secret,
 *   confirmed by a code before it replaces the old one, the replay step, the wrong
 *   codes and any lockout cleared, and every session ended (`tokenVersion` bumped).
 * - **--reset-password** asks a new password twice and ends every session.
 * - **--disable** / **--enable** end or allow sign-in; disabling ends every session.
 *
 * The secret is stored encrypted under `PLATFORM_TOTP_KEY` (`AesTotpSecretCipher`),
 * so the key must be in the environment this runs in, the API's own. Each act leaves
 * a `platform_audit_log` row with no operator (the terminal is nobody's session):
 * ids and the act, never the email, the password or the secret. Nothing is printed
 * but the operator's id, the email typed and, once, the enrolment address.
 */
import type { ConfigService } from '@nestjs/config';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { PrismaClient as RegistryPrismaClient } from '../generated/registry-client';
import type { PasswordHasher, TotpService } from '../domain/interfaces/otp-repository.interface';
import type { TotpSecretCipher } from '../domain/interfaces/platform-auth.interface';
import { BcryptPasswordHasher } from '../infrastructure/security/bcrypt-password.hasher';
import { AesTotpSecretCipher } from '../infrastructure/security/totp-secret-cipher';
import { OtplibTotpService } from '../infrastructure/security/totp.service';

/** The staff accounts' minimum (`staffPassword` in shared `auth.schema.ts`); an operator's is never shorter. */
export const OPERATOR_PASSWORD_MIN_LENGTH = 10;
const OPERATOR_PASSWORD_MAX_LENGTH = 200;
/** Codes the enrolment accepts before it gives up and writes nothing. */
const ENROLMENT_ATTEMPTS = 3;
/** The issuer an authenticator app shows beside the account. */
const TOTP_ISSUER = 'Baladyati System Admin';

type Command = 'create' | 'reset-totp' | 'reset-password' | 'disable' | 'enable';

export interface OperatorArgs {
  command: Command;
  email: string;
  name?: string;
}

export function parseOperatorArgs(argv: string[]): OperatorArgs {
  const get = (flag: string): string | undefined => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const usage =
    'Usage: platform:create-operator --email <email> (--name <display name> | --reset-totp | --reset-password | --disable | --enable)';

  const email = get('--email')?.trim();
  const commands = (['reset-totp', 'reset-password', 'disable', 'enable'] as const).filter((flag) => argv.includes(`--${flag}`));
  if (!email || commands.length > 1) throw new Error(usage);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('--email is not an email address');

  if (commands.length === 1) return { command: commands[0]!, email };
  const name = get('--name')?.trim();
  if (!name) throw new Error(`--name is required when creating. ${usage}`);
  return { command: 'create', email, name };
}

/** What the command reads and writes: the registry's `platform_operators` and `platform_audit_log`. */
export interface OperatorStore {
  findByEmail(emailNormalized: string): Promise<{ id: string; disabledAt: Date | null } | null>;
  create(row: { email: string; emailNormalized: string; displayName: string; passwordHash: string; totpSecret: string; totpConfirmedAt: Date }): Promise<{ id: string }>;
  replaceFactor(id: string, totpSecret: string, confirmedAt: Date): Promise<void>;
  setPassword(id: string, passwordHash: string): Promise<void>;
  setDisabled(id: string, disabledAt: Date | null): Promise<void>;
  audit(action: string, operatorId: string): Promise<void>;
}

/** The terminal: a line, a line typed without echo, and what is said back. */
export interface OperatorTerminal {
  ask(prompt: string): Promise<string>;
  askHidden(prompt: string): Promise<string>;
  say(line: string): void;
}

export interface OperatorTools {
  hasher: PasswordHasher;
  totp: TotpService;
  cipher: TotpSecretCipher;
  now: () => Date;
}

export async function runOperatorCommand(args: OperatorArgs, store: OperatorStore, terminal: OperatorTerminal, tools: OperatorTools): Promise<void> {
  if (!tools.cipher.isConfigured()) {
    throw new Error('PLATFORM_TOTP_KEY is not set here: run this where the API runs, with its .env');
  }
  const emailNormalized = args.email.toLowerCase();
  const existing = await store.findByEmail(emailNormalized);

  if (args.command === 'create') {
    if (existing) throw new Error(`An operator '${args.email}' already exists: use --reset-totp or --reset-password`);
    const passwordHash = await tools.hasher.hash(await newPassword(terminal));
    const secret = await enrol(args.email, terminal, tools);
    const created = await store.create({
      email: args.email,
      emailNormalized,
      displayName: args.name!,
      passwordHash,
      totpSecret: tools.cipher.encrypt(secret),
      totpConfirmedAt: tools.now(),
    });
    await store.audit('platform.operator.created', created.id);
    terminal.say(`\n✓ Operator ${created.id} ('${args.email}') created, with a confirmed authenticator.`);
    return;
  }

  if (!existing) throw new Error(`No operator '${args.email}'`);

  switch (args.command) {
    case 'reset-totp': {
      const secret = await enrol(args.email, terminal, tools);
      await store.replaceFactor(existing.id, tools.cipher.encrypt(secret), tools.now());
      await store.audit('platform.operator.totp_reset', existing.id);
      terminal.say(`\n✓ Operator ${existing.id}: new authenticator confirmed; every session ended.`);
      return;
    }
    case 'reset-password': {
      await store.setPassword(existing.id, await tools.hasher.hash(await newPassword(terminal)));
      await store.audit('platform.operator.password_reset', existing.id);
      terminal.say(`\n✓ Operator ${existing.id}: password changed; every session ended.`);
      return;
    }
    case 'disable':
    case 'enable': {
      const disabledAt = args.command === 'disable' ? tools.now() : null;
      await store.setDisabled(existing.id, disabledAt);
      await store.audit(args.command === 'disable' ? 'platform.operator.disabled' : 'platform.operator.enabled', existing.id);
      terminal.say(`\n✓ Operator ${existing.id} ${args.command === 'disable' ? 'disabled; every session ended' : 'may sign in again'}.`);
      return;
    }
  }
}

async function newPassword(terminal: OperatorTerminal): Promise<string> {
  const password = await terminal.askHidden('Password: ');
  if (password.length < OPERATOR_PASSWORD_MIN_LENGTH || password.length > OPERATOR_PASSWORD_MAX_LENGTH) {
    throw new Error(`The password must be ${OPERATOR_PASSWORD_MIN_LENGTH} to ${OPERATOR_PASSWORD_MAX_LENGTH} characters`);
  }
  if ((await terminal.askHidden('Password again: ')) !== password) throw new Error('The two passwords differ: nothing was written');
  return password;
}

/** A new secret, shown once, and returned only once a code from it is right. */
async function enrol(email: string, terminal: OperatorTerminal, tools: OperatorTools): Promise<string> {
  const secret = tools.totp.generateSecret();
  terminal.say('\nAdd this to the operator’s authenticator app (shown once, never stored in clear):');
  terminal.say(`  ${tools.totp.keyUri(secret, email, TOTP_ISSUER)}`);
  terminal.say(`  secret: ${secret}\n`);
  for (let attempt = 1; attempt <= ENROLMENT_ATTEMPTS; attempt++) {
    const code = (await terminal.ask('Code from the app: ')).trim();
    if (tools.totp.matchStep(code, secret, tools.now()) !== null) return secret;
    terminal.say(attempt < ENROLMENT_ATTEMPTS ? '  That code is not right; try the current one.' : '');
  }
  throw new Error('No correct code: nothing was written');
}

function prismaStore(registry: RegistryPrismaClient): OperatorStore {
  return {
    findByEmail: (emailNormalized) =>
      registry.platformOperator.findUnique({ where: { emailNormalized }, select: { id: true, disabledAt: true } }),
    create: (row) => registry.platformOperator.create({ data: row, select: { id: true } }),
    replaceFactor: async (id, totpSecret, confirmedAt) => {
      await registry.platformOperator.update({
        where: { id },
        data: {
          totpSecret,
          totpConfirmedAt: confirmedAt,
          lastTotpStep: null,
          totpFailedAttempts: 0,
          totpLockedUntil: null,
          tokenVersion: { increment: 1 },
        },
      });
    },
    setPassword: async (id, passwordHash) => {
      await registry.platformOperator.update({ where: { id }, data: { passwordHash, tokenVersion: { increment: 1 } } });
    },
    setDisabled: async (id, disabledAt) => {
      await registry.platformOperator.update({
        where: { id },
        data: disabledAt ? { disabledAt, tokenVersion: { increment: 1 } } : { disabledAt: null },
      });
    },
    audit: async (action, operatorId) => {
      await registry.platformAuditEntry.create({
        data: { operatorId: null, action, entityType: 'PlatformOperator', entityId: operatorId },
      });
    },
  };
}

/**
 * A terminal over stdin and stdout; a hidden prompt echoes nothing it is typed.
 * Lines are queued as they arrive, not read with `question`: a line typed or pasted
 * before its prompt would otherwise be dropped and the next prompt wait forever.
 */
function processTerminal(): OperatorTerminal & { close(): void } {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY === true });
  const queued: string[] = [];
  const waiting: ((line: string) => void)[] = [];
  let ended = false;
  lines.on('line', (line) => (waiting.length > 0 ? waiting.shift()!(line) : queued.push(line)));
  lines.on('close', () => {
    ended = true;
    for (const resolve of waiting.splice(0)) resolve('');
  });
  const question = async (prompt: string, hidden: boolean) => {
    process.stdout.write(prompt);
    muted = hidden;
    const answer = queued.length > 0 || ended ? (queued.shift() ?? '') : await new Promise<string>((resolve) => waiting.push(resolve));
    muted = false;
    if (hidden) process.stdout.write('\n');
    return answer;
  };
  return {
    ask: (prompt) => question(prompt, false),
    askHidden: (prompt) => question(prompt, true),
    say: (line) => console.log(line),
    close: () => lines.close(),
  };
}

async function main(): Promise<void> {
  const args = parseOperatorArgs(process.argv.slice(2));
  try {
    process.loadEnvFile('.env');
  } catch {
    // No file: the settings may already be in the environment.
  }
  const config = { get: (name: string) => process.env[name] } as unknown as ConfigService;
  const registry = new RegistryPrismaClient();
  const terminal = processTerminal();
  try {
    await runOperatorCommand(args, prismaStore(registry), terminal, {
      hasher: new BcryptPasswordHasher(),
      totp: new OtplibTotpService(),
      cipher: new AesTotpSecretCipher(config),
      now: () => new Date(),
    });
  } finally {
    terminal.close();
    await registry.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(`\n✗ ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
