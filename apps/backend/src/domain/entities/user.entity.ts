import { citizenDisplayName } from '@mechanization/shared-schemas';
import { AggregateRoot } from './aggregate-root.base';
import { DOMAIN_EVENTS } from './domain-events';
import { ForbiddenError, ValidationError } from '../errors/domain-error';

export type UserKind = 'STAFF' | 'CITIZEN';
export type StaffRole =
  | 'SUPER_ADMIN'
  | 'AUDITOR'
  | 'FIELD_INSPECTOR'
  | 'COLLECTOR'
  | 'ACCOUNTANT'
  | 'ADMINISTRATIVE_OFFICER'
  | 'VIEWER';

export interface StaffProps {
  id: string;
  tenantSlug: string;
  email: string;
  passwordHash: string;
  role: StaffRole;
  firstName: string;
  lastName: string;
  isActive: boolean;
  tokenVersion?: number;
  lastTotpStep?: bigint | null;
  totpSecret?: string | null;
  totpConfirmedAt?: Date | null;
  /** A secret an enrolment issued that no code has confirmed yet (0116); sign-in never reads it. */
  totpPendingSecret?: string | null;
  /** While in the future, no code is checked for this account (0101). */
  totpLockedUntil?: Date | null;
  /** The key of the Day3ati role an administrator chose for this account (0124); null: no Day3ati account. */
  day3atiRole?: string | null;
  /** The permissions Day3ati listed for that role when it was last chosen or synced (0124). */
  day3atiPermissions?: readonly string[];
  /** Its Day3ati id once Day3ati accepted the account (0123), else null. */
  day3atiUserId?: string | null;
}

export interface CitizenProps {
  id: string;
  tenantSlug: string;
  phone: string;
  whatsapp?: string | null;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  referenceNumber: string;
  identityDocType: string;
  identityDocNumber: string;
  isActive: boolean;
  tokenVersion?: number;
  /** نوع الملف — an estate is named «ورثة المرحوم …» (0076). Absent reads as a household. */
  residence?: string | null;
}

/**
 * One user concept for both staff and citizens.
 *
 * v1 kept two tables, two token formats and two guards, which meant every
 * "does this token's tenant match the URL's tenant" check existed twice — and a
 * check that exists twice is a check that eventually exists once.
 */
export class User extends AggregateRoot<typeof DOMAIN_EVENTS.USER_LOGGED_IN> {
  private constructor(
    readonly id: string,
    readonly kind: UserKind,
    readonly tenantSlug: string,
    private readonly attrs: Record<string, unknown>,
  ) {
    super();
  }

  static staff(props: StaffProps): User {
    if (!props.email.includes('@')) {
      throw new ValidationError({
        code: 'STAFF_EMAIL_REQUIRED',
        message: 'A staff account requires a valid email',
      });
    }
    return new User(props.id, 'STAFF', props.tenantSlug, { ...props });
  }

  static citizen(props: CitizenProps): User {
    return new User(props.id, 'CITIZEN', props.tenantSlug, { ...props });
  }

  get isActive(): boolean {
    return this.attrs.isActive === true;
  }

  get role(): StaffRole | undefined {
    return this.attrs.role as StaffRole | undefined;
  }

  get email(): string | undefined {
    return this.attrs.email as string | undefined;
  }

  get phone(): string | undefined {
    return this.attrs.phone as string | undefined;
  }

  get passwordHash(): string | undefined {
    return this.attrs.passwordHash as string | undefined;
  }

  /** Stamped into every token this account is issued. See the schema note. */
  get tokenVersion(): number {
    return (this.attrs.tokenVersion as number | undefined) ?? 0;
  }

  /**
   * The TOTP step this account last authenticated with, or `null`.
   *
   * Compared against the step a submitted code was generated in, which is
   * what makes a code single-use: within the one-step window the same digits
   * verify for about ninety seconds, so "it verified" is not on its own enough.
   */
  get lastTotpStep(): number | null {
    const raw = this.attrs.lastTotpStep as bigint | number | null | undefined;
    return raw === null || raw === undefined ? null : Number(raw);
  }

  /**
   * Whether wrong codes have locked this account's second factor at `now`.
   * Read as loaded; the write that accepts a code checks it again, so a code
   * sent while a lockout is being set is still refused.
   */
  totpLockedAt(now: Date): Date | null {
    const until = this.attrs.totpLockedUntil as Date | null | undefined;
    return until && until.getTime() > now.getTime() ? until : null;
  }

  get totpSecret(): string | undefined {
    return (this.attrs.totpSecret as string | null | undefined) ?? undefined;
  }

  /**
   * The secret an enrolment is waiting to have confirmed (0116), else an
   * unconfirmed `totpSecret` an enrolment started before 0116 left behind.
   * Never the confirmed factor: that one signs in, this one does not yet.
   */
  get enrolmentSecret(): string | undefined {
    const pending = this.attrs.totpPendingSecret as string | null | undefined;
    if (pending) return pending;
    return this.attrs.totpConfirmedAt ? undefined : this.totpSecret;
  }

  /** As every screen names the file — «ورثة المرحوم …» for an estate (0076). */
  get fullName(): string {
    return citizenDisplayName({
      firstName: (this.attrs.firstName as string | null) ?? null,
      middleName: (this.attrs.middleName as string | null) ?? null,
      lastName: (this.attrs.lastName as string | null) ?? null,
      residence: (this.attrs.residence as string | null) ?? null,
    });
  }

  /**
   * SUPER_ADMIN holds the keys to every citizen's national ID number, residency
   * status and documents in this municipality, which is the case for making 2FA
   * a requirement there. **Nothing reads this yet**: sign-in asks for a code
   * from whoever has enrolled (`IdentityService.challengeTotp`), so an
   * unenrolled SUPER_ADMIN signs in with a password alone. Whether it becomes
   * mandatory, with an enrolment-only session, is Undecided (docs/security.md
   * Known gaps).
   */
  get requiresTotp(): boolean {
    return this.kind === 'STAFF' && this.role === 'SUPER_ADMIN';
  }

  get hasConfirmedTotp(): boolean {
    return Boolean(this.attrs.totpSecret && this.attrs.totpConfirmedAt);
  }

  /** The Day3ati role chosen for this account (0124), or null for none. */
  get day3atiRole(): string | null {
    return (this.attrs.day3atiRole as string | null | undefined) ?? null;
  }

  /** What that role allows on Day3ati, as last listed (0124); empty with no role. */
  get day3atiPermissions(): readonly string[] {
    return (this.attrs.day3atiPermissions as readonly string[] | undefined) ?? [];
  }

  /** The Day3ati id of this account (0123), once Day3ati accepted it. */
  get day3atiUserId(): string | undefined {
    return (this.attrs.day3atiUserId as string | null | undefined) ?? undefined;
  }

  /**
   * Called before a session is issued. Refuses a deactivated account.
   */
  assertMayStartSession(): void {
    if (!this.isActive) {
      throw new ForbiddenError({
        code: 'ACCOUNT_DEACTIVATED',
        message: 'This account has been deactivated',
      });
    }
  }

  recordLogin(context: { ip?: string; userAgent?: string }): void {
    this.record(DOMAIN_EVENTS.USER_LOGGED_IN, {
      userId: this.id,
      kind: this.kind,
      role: this.role,
      email: this.email,
      tenantSlug: this.tenantSlug,
      ip: context.ip,
      userAgent: context.userAgent,
    });
  }
}
