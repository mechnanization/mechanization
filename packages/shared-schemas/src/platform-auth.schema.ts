import { z } from 'zod';
import { typeError } from './type-error';

/**
 * The platform operator's sign-in: an identity of its own, never a municipality's
 * staff account (docs/platform-admin-plan.md §4). Email, password and the current
 * TOTP code travel together in one step, and a wrong part is never named: the
 * refusal is `PLATFORM_LOGIN_INVALID` whichever it was. There is no enrolment or
 * password-change body: those are done by a CLI on the server.
 */
export const platformLoginSchema = z.object({
  email: z
    .string(typeError({ required: 'اكتب البريد الإلكتروني' }))
    .trim()
    .toLowerCase()
    .email('البريد الإلكتروني غير صالح'),
  password: z.string(typeError({ required: 'اكتب كلمة المرور' })).min(8, 'كلمة المرور قصيرة جداً'),
  totpCode: z
    .string(typeError({ required: 'اكتب رمز التحقق' }))
    .trim()
    .regex(/^\d{6}$/, 'رمز التحقق مكوّن من 6 أرقام'),
});
export type PlatformLoginInput = z.infer<typeof platformLoginSchema>;

/** Who is signed in. Never the hash, the secret or a token version. */
export interface PlatformOperatorSelf {
  id: string;
  email: string;
  displayName: string;
}

/**
 * What a sign-in or a refresh answers (the refresh token travels in its own
 * httpOnly cookie, never here). The access token is held in memory by the console,
 * never in storage.
 */
export interface PlatformSession {
  accessToken: string;
  /** When the access token ends, as an ISO instant. */
  expiresAt: string;
  operator: PlatformOperatorSelf;
}
