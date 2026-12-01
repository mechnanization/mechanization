import { createTranslator } from 'next-intl';
import { FORMAT_LOCALE } from './api-errors';
import { heldKey, keyIsSpent, markInDoubt, outcomeInDoubt, spendKey, type KeyScope } from './request-id';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  SUBMIT-09: a case, a visit and a damage reading carry a retry key (`clientRequestId`, 0117, SUBMIT-08), so a
  press repeated after a lost answer is answered with the first record (`replayed: true`) instead of writing a
  second. One scope per form and target: the case editor's new case, a unit's «فتح حالة متابعة», a visit's
  follow-up case, a unit's visit, and a unit's or a building's damage reading. The drawer and the full-page
  matrix are two drawings of the same forms, so they share a scope.

  Occupancy takes no key (open-decisions §27): it is an upsert on the open spell.
*/
export const CENSUS_KEY_SCOPES = {
  newCase: 'case:new',
  unitCase: (unitId: string) => `case:unit:${unitId}`,
  followUpCase: (unitId: string) => `case:follow-up:${unitId}`,
  visit: (unitId: string) => `visit:${unitId}`,
  damage: (target: { unitId?: string; buildingId?: string }) =>
    target.unitId ? `damage:unit:${target.unitId}` : `damage:building:${target.buildingId ?? ''}`,
} satisfies Record<string, KeyScope | ((...args: never[]) => KeyScope)>;

/**
 * Sends one act under its held key and settles the key by the answer.
 *
 * The key policy is every retry key's (`lib/request-id.ts`): held from the first press, kept across every
 * failure and every edit, marked in doubt when nothing says the attempt did not land (`outcomeInDoubt`), and
 * spent only once the server confirms the act exists — a 2xx, replayed or not, or a refusal `keyIsSpent`
 * names (`CASE_REQUEST_KEY_REUSED` and its two siblings: the key already recorded another act).
 */
export async function sendWithRetryKey<T>(
  tenant: string,
  scope: KeyScope,
  send: (clientRequestId: string) => Promise<T>,
): Promise<T> {
  const clientRequestId = heldKey(tenant, scope);
  try {
    const answer = await send(clientRequestId);
    spendKey(tenant, scope);
    return answer;
  } catch (caught) {
    if (keyIsSpent(caught)) spendKey(tenant, scope);
    else if (outcomeInDoubt(caught)) markInDoubt(tenant, scope);
    throw caught;
  }
}

/**
 * What a census write tells the officer: a fresh act's sentence (a success toast), or one answered from an
 * earlier press (a warning, never the fresh-success one: the record was already there).
 */
export type WriteOutcome = string | { message: string; replayed: true };

export function outcomeToast(outcome: WriteOutcome): { tone: 'success' | 'warning'; message: string } {
  return typeof outcome === 'string' ? { tone: 'success', message: outcome } : { tone: 'warning', message: outcome.message };
}

const REPLAY = {
  ar: createTranslator({ locale: FORMAT_LOCALE.ar, messages: { censusReplay: ar.censusReplay }, namespace: 'censusReplay' }),
  en: createTranslator({ locale: FORMAT_LOCALE.en, messages: { censusReplay: en.censusReplay }, namespace: 'censusReplay' }),
};

/** The words for a record an earlier press already wrote, in the page's language. */
export function replayWords(locale: string) {
  return locale === 'en' ? REPLAY.en : REPLAY.ar;
}
