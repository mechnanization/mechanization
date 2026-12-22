import type {
  HomeContentAvailability,
  HomeNoticeInput,
  HomeNoticeView,
  HomePollInput,
  HomePollView,
  UsefulNumberInput,
  UsefulNumberView,
} from '@mechanization/shared-schemas';
import { apiFetch } from './core';

// ─────────────────────────────  The Home content of the residents' app, on Day3ati  ─────────────────────────────

/** The three lists, by the last part of their address, and what each holds and takes. */
export interface HomeContentLists {
  notices: { view: HomeNoticeView; input: HomeNoticeInput };
  'useful-numbers': { view: UsefulNumberView; input: UsefulNumberInput };
  polls: { view: HomePollView; input: HomePollInput };
}
export type HomeContentList = keyof HomeContentLists;

const address = (list: HomeContentList, locale: string, rest = ''): string =>
  `/home-content/${list}${rest}?lang=${locale === 'en' ? 'en' : 'ar'}`;

export function getHomeContentAvailability(tenant: string, token: string, signal?: AbortSignal) {
  return apiFetch<HomeContentAvailability>(tenant, '/home-content/availability', { token, signal });
}

export function getHomeContent<L extends HomeContentList>(
  tenant: string,
  token: string,
  locale: string,
  list: L,
  signal?: AbortSignal,
) {
  return apiFetch<Array<HomeContentLists[L]['view']>>(tenant, address(list, locale), { token, signal });
}

/** Adds an item, or with an `id` replaces the whole of one. */
export function saveHomeContent<L extends HomeContentList>(
  tenant: string,
  token: string,
  locale: string,
  list: L,
  id: string | null,
  input: HomeContentLists[L]['input'],
) {
  return apiFetch<HomeContentLists[L]['view']>(tenant, address(list, locale, id ? `/${encodeURIComponent(id)}` : ''), {
    token,
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(input),
  });
}

export function deleteHomeContent(tenant: string, token: string, locale: string, list: HomeContentList, id: string) {
  return apiFetch<void>(tenant, address(list, locale, `/${encodeURIComponent(id)}`), { token, method: 'DELETE' });
}

/** Ends a poll now. */
export function closeHomePoll(tenant: string, token: string, locale: string, id: string) {
  return apiFetch<HomePollView>(tenant, address('polls', locale, `/${encodeURIComponent(id)}/close`), {
    token,
    method: 'POST',
  });
}
