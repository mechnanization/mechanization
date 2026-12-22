import {
  HOME_NOTICE_KIND,
  type HomeNoticeKind,
  type HomeNoticeView,
  type HomePollView,
  type UsefulNumberView,
} from '@mechanization/shared-schemas';
import { instant, isObject, localizedName, readAll, wholeNumber } from '../day3ati/day3ati-reading';

/**
 * One list of the residents' app's Home on Day3ati: where it lives, how an item is
 * read, and what the audit trail calls it. `HomeContentService` does the same four
 * things with each.
 */
export interface HomeResource<View extends { id: string }> {
  path: string;
  entity: 'HomeNotice' | 'UsefulNumber' | 'HomePoll';
  /** The audit action's stem: `HOME_NOTICE` is filed as `HOME_NOTICE_CREATED`, `_UPDATED`, `_DELETED`. */
  action: 'HOME_NOTICE' | 'USEFUL_NUMBER' | 'HOME_POLL';
  /** `null` for an answer that is not what the contract says. */
  read: (raw: unknown) => View | null;
  /** What the audit row keeps: switches, times and counts, never a text or a phone number. */
  after: (view: View) => Record<string, unknown>;
}

const MANAGE = '/api/v1/community/manage';

export const HOME_NOTICES: HomeResource<HomeNoticeView> = {
  path: `${MANAGE}/notices`,
  entity: 'HomeNotice',
  action: 'HOME_NOTICE',
  after: ({ kind, startsAt, endsAt }) => ({ kind, startsAt, endsAt }),
  read: (raw) => {
    if (!isObject(raw)) return null;
    const title = localizedName(raw.title);
    const detail = raw.detail === null ? null : localizedName(raw.detail);
    const startsAt = instant(raw.startsAt);
    const endsAt = instant(raw.endsAt);
    if (
      typeof raw.id !== 'string' ||
      !(HOME_NOTICE_KIND as readonly unknown[]).includes(raw.kind) ||
      !title ||
      (raw.detail !== null && !detail) ||
      !startsAt ||
      !endsAt ||
      typeof raw.isShownNow !== 'boolean'
    ) {
      return null;
    }
    return { id: raw.id, kind: raw.kind as HomeNoticeKind, title, detail, startsAt, endsAt, isShownNow: raw.isShownNow };
  },
};

export const USEFUL_NUMBERS: HomeResource<UsefulNumberView> = {
  path: `${MANAGE}/useful-numbers`,
  entity: 'UsefulNumber',
  action: 'USEFUL_NUMBER',
  after: ({ sortOrder, isActive }) => ({ sortOrder, isActive }),
  read: (raw) => {
    if (!isObject(raw)) return null;
    const label = localizedName(raw.label);
    const sortOrder = wholeNumber(raw.sortOrder);
    if (
      typeof raw.id !== 'string' ||
      !label ||
      typeof raw.number !== 'string' ||
      sortOrder === null ||
      typeof raw.isActive !== 'boolean'
    ) {
      return null;
    }
    return { id: raw.id, label, number: raw.number, sortOrder, isActive: raw.isActive };
  },
};

export const HOME_POLLS: HomeResource<HomePollView> = {
  path: `${MANAGE}/polls`,
  entity: 'HomePoll',
  action: 'HOME_POLL',
  after: ({ endsAt, options, totalVotes }) => ({ endsAt, answers: options.length, totalVotes }),
  read: (raw) => {
    if (!isObject(raw)) return null;
    const question = localizedName(raw.question);
    const endsAt = instant(raw.endsAt);
    const totalVotes = wholeNumber(raw.totalVotes);
    const options = readAll(raw.options, toPollOption);
    if (
      typeof raw.id !== 'string' ||
      !question ||
      !endsAt ||
      typeof raw.isOpen !== 'boolean' ||
      totalVotes === null ||
      !options
    ) {
      return null;
    }
    return {
      id: raw.id,
      question,
      endsAt,
      isOpen: raw.isOpen,
      totalVotes,
      options: options.sort((a, b) => a.sortOrder - b.sortOrder).map(({ id, label, votes }) => ({ id, label, votes })),
    };
  },
};

function toPollOption(raw: unknown) {
  if (!isObject(raw)) return null;
  const label = localizedName(raw.label);
  const sortOrder = wholeNumber(raw.sortOrder);
  const votes = wholeNumber(raw.votes);
  if (typeof raw.id !== 'string' || !label || sortOrder === null || votes === null) return null;
  return { id: raw.id, label, sortOrder, votes };
}
