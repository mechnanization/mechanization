import type {
  AssignComplaintInput,
  ChangeComplaintStatusInput,
  ComplaintCategoryView,
  ComplaintCounts,
  ComplaintNearbyReport,
  ComplaintOfficer,
  ComplaintPriority,
  ComplaintReorderInput,
  ComplaintReplyInput,
  ComplaintReportDetail,
  ComplaintReportPage,
  ComplaintSettingsInput,
  ComplaintSettingsView,
  ComplaintStage,
  ComplaintStatsView,
  ComplaintStatusView,
  ComplaintTeamInput,
  ComplaintTeamView,
  ComplaintsAvailability,
  CreateComplaintCategoryInput,
  CreateComplaintStatusInput,
  EditComplaintInput,
  MergeComplaintInput,
  UpdateComplaintCategoryInput,
  UpdateComplaintStatusInput,
} from '@mechanization/shared-schemas';
import { apiFetch } from './core';
import { uploadWithProgress } from './upload';

// ─────────────────────────────  «الشكاوى» on Day3ati  ─────────────────────────────

/** The language Day3ati writes its own messages in: the page's, `ar` or `en`. */
const lang = (locale: string): string => (locale === 'en' ? 'en' : 'ar');
const withLang = (path: string, locale: string, query: Record<string, string | undefined> = {}): string => {
  const params = new URLSearchParams({ lang: lang(locale) });
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, value);
  return `${path}?${params.toString()}`;
};

const id = (value: string): string => encodeURIComponent(value);

/** One read or write, as every endpoint here sends it. */
function call<T>(
  tenant: string,
  token: string,
  path: string,
  init: { method?: 'POST' | 'PUT' | 'DELETE'; body?: unknown; signal?: AbortSignal; background?: boolean } = {},
): Promise<T> {
  return apiFetch<T>(tenant, path, {
    token,
    signal: init.signal,
    background: init.background,
    ...(init.method ? { method: init.method } : {}),
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
}

/** Whether Complaints is on for this municipality and this account (`GET complaints/availability`). */
export function getComplaintsAvailability(tenant: string, token: string, signal?: AbortSignal) {
  return call<ComplaintsAvailability>(tenant, token, '/complaints/availability', { signal });
}

/** The accounts switched on to handle complaints: a team's candidates. */
export function getComplaintOfficers(tenant: string, token: string, signal?: AbortSignal) {
  return call<{ items: ComplaintOfficer[] }>(tenant, token, '/complaints/officers', { signal });
}

/* ── The queue ─────────────────────────────────────────────────────── */

export interface ComplaintReportFilters {
  stage?: ComplaintStage;
  statusId?: string;
  categoryId?: string;
  teamId?: string;
  /** The assignee's Day3ati id. */
  assigneeId?: string;
  priority?: ComplaintPriority;
  overdue?: boolean;
  q?: string;
}

/** One page of the queue, newest first. `background` marks the page's own timer re-reading it. */
export function getComplaintReports(
  tenant: string,
  token: string,
  locale: string,
  filters: ComplaintReportFilters,
  page: { cursor?: string; limit?: number } = {},
  signal?: AbortSignal,
  options: { background?: boolean } = {},
) {
  const path = withLang('/complaints/reports', locale, {
    stage: filters.stage,
    statusId: filters.statusId,
    categoryId: filters.categoryId,
    teamId: filters.teamId,
    assigneeId: filters.assigneeId,
    priority: filters.priority,
    overdue: filters.overdue === undefined ? undefined : String(filters.overdue),
    q: filters.q,
    cursor: page.cursor,
    limit: page.limit === undefined ? undefined : String(page.limit),
  });
  return call<ComplaintReportPage>(tenant, token, path, { signal, background: options.background });
}

export function getComplaintCounts(
  tenant: string,
  token: string,
  locale: string,
  signal?: AbortSignal,
  options: { background?: boolean } = {},
) {
  return call<ComplaintCounts>(tenant, token, withLang('/complaints/reports/counts', locale), {
    signal,
    background: options.background,
  });
}

export function getComplaintReport(
  tenant: string,
  token: string,
  locale: string,
  reportId: string,
  signal?: AbortSignal,
  options: { background?: boolean } = {},
) {
  return call<ComplaintReportDetail>(tenant, token, withLang(`/complaints/reports/${id(reportId)}`, locale), {
    signal,
    background: options.background,
  });
}

/** Open reports within about 100 m: likely the same problem. */
export function getNearbyComplaints(tenant: string, token: string, locale: string, reportId: string, signal?: AbortSignal) {
  return call<ComplaintNearbyReport[]>(
    tenant,
    token,
    withLang(`/complaints/reports/${id(reportId)}/nearby`, locale),
    { signal },
  );
}

/* ── Acting on a report; each answers the report as it now stands ────── */

const act = <Input>(method: 'PUT' | 'POST', suffix: string) =>
  (tenant: string, token: string, locale: string, reportId: string, input: Input, signal?: AbortSignal) =>
    call<ComplaintReportDetail>(tenant, token, withLang(`/complaints/reports/${id(reportId)}${suffix}`, locale), {
      method,
      body: input,
      signal,
    });

export const editComplaint = act<EditComplaintInput>('PUT', '');
export const changeComplaintStatus = act<ChangeComplaintStatusInput>('PUT', '/status');
export const assignComplaint = act<AssignComplaintInput>('PUT', '/assignment');
export const replyToComplaint = act<ComplaintReplyInput>('POST', '/replies');
/** Closes this report as a duplicate of `intoId`. */
export const mergeComplaint = act<MergeComplaintInput>('POST', '/merge');

/** An «after» photo of the fix, with how much of it has gone. `form` holds `photo` alone. */
export function uploadComplaintPhoto(
  tenant: string,
  token: string,
  locale: string,
  reportId: string,
  form: FormData,
  options: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
) {
  return uploadWithProgress<ComplaintReportDetail>(
    tenant,
    token,
    withLang(`/complaints/reports/${id(reportId)}/photos`, locale),
    form,
    options,
  );
}

/** The numbers of a period, in days (`YYYY-MM-DD`); either side may be left out. */
export function getComplaintStats(
  tenant: string,
  token: string,
  locale: string,
  period: { from?: string; to?: string },
  signal?: AbortSignal,
) {
  return call<ComplaintStatsView>(tenant, token, withLang('/complaints/stats', locale, period), { signal });
}

/* ── Setup: problem types, statuses, teams, settings ────────────────── */

export function getComplaintCategories(tenant: string, token: string, locale: string, signal?: AbortSignal) {
  return call<ComplaintCategoryView[]>(tenant, token, withLang('/complaints/categories', locale), { signal });
}

export function createComplaintCategory(tenant: string, token: string, locale: string, input: CreateComplaintCategoryInput) {
  return call<ComplaintCategoryView>(tenant, token, withLang('/complaints/categories', locale), {
    method: 'POST',
    body: input,
  });
}

export function updateComplaintCategory(
  tenant: string,
  token: string,
  locale: string,
  categoryId: string,
  input: UpdateComplaintCategoryInput,
) {
  return call<ComplaintCategoryView>(tenant, token, withLang(`/complaints/categories/${id(categoryId)}`, locale), {
    method: 'PUT',
    body: input,
  });
}

export function reorderComplaintCategories(tenant: string, token: string, locale: string, input: ComplaintReorderInput) {
  return call<ComplaintCategoryView[]>(tenant, token, withLang('/complaints/categories/order', locale), {
    method: 'PUT',
    body: input,
  });
}

export function getComplaintStatuses(
  tenant: string,
  token: string,
  locale: string,
  includeRetired: boolean,
  signal?: AbortSignal,
) {
  const path = withLang('/complaints/statuses', locale, { includeRetired: includeRetired ? 'true' : undefined });
  return call<ComplaintStatusView[]>(tenant, token, path, { signal });
}

export function createComplaintStatus(tenant: string, token: string, locale: string, input: CreateComplaintStatusInput) {
  return call<ComplaintStatusView>(tenant, token, withLang('/complaints/statuses', locale), {
    method: 'POST',
    body: input,
  });
}

export function updateComplaintStatus(
  tenant: string,
  token: string,
  locale: string,
  statusId: string,
  input: UpdateComplaintStatusInput,
) {
  return call<ComplaintStatusView>(tenant, token, withLang(`/complaints/statuses/${id(statusId)}`, locale), {
    method: 'PUT',
    body: input,
  });
}

export function reorderComplaintStatuses(tenant: string, token: string, locale: string, input: ComplaintReorderInput) {
  return call<ComplaintStatusView[]>(tenant, token, withLang('/complaints/statuses/order', locale), {
    method: 'PUT',
    body: input,
  });
}

/** Deletes an unused status, else retires it and moves its reports to `replacementId`. */
export function removeComplaintStatus(
  tenant: string,
  token: string,
  locale: string,
  statusId: string,
  replacementId?: string,
) {
  return call<void>(tenant, token, withLang(`/complaints/statuses/${id(statusId)}`, locale, { replacementId }), {
    method: 'DELETE',
  });
}

export function getComplaintTeams(tenant: string, token: string, locale: string, signal?: AbortSignal) {
  return call<ComplaintTeamView[]>(tenant, token, withLang('/complaints/teams', locale), { signal });
}

export function createComplaintTeam(tenant: string, token: string, locale: string, input: ComplaintTeamInput) {
  return call<ComplaintTeamView>(tenant, token, withLang('/complaints/teams', locale), { method: 'POST', body: input });
}

export function updateComplaintTeam(
  tenant: string,
  token: string,
  locale: string,
  teamId: string,
  input: ComplaintTeamInput,
) {
  return call<ComplaintTeamView>(tenant, token, withLang(`/complaints/teams/${id(teamId)}`, locale), {
    method: 'PUT',
    body: input,
  });
}

/** `memberId` is the member's Day3ati id. */
export function addComplaintTeamMember(tenant: string, token: string, locale: string, teamId: string, memberId: string) {
  return call<ComplaintTeamView>(
    tenant,
    token,
    withLang(`/complaints/teams/${id(teamId)}/members/${id(memberId)}`, locale),
    { method: 'PUT' },
  );
}

export function removeComplaintTeamMember(
  tenant: string,
  token: string,
  locale: string,
  teamId: string,
  memberId: string,
) {
  return call<void>(tenant, token, withLang(`/complaints/teams/${id(teamId)}/members/${id(memberId)}`, locale), {
    method: 'DELETE',
  });
}

export function getComplaintSettings(tenant: string, token: string, locale: string, signal?: AbortSignal) {
  return call<ComplaintSettingsView>(tenant, token, withLang('/complaints/settings', locale), { signal });
}

export function saveComplaintSettings(tenant: string, token: string, locale: string, input: ComplaintSettingsInput) {
  return call<ComplaintSettingsView>(tenant, token, withLang('/complaints/settings', locale), {
    method: 'PUT',
    body: input,
  });
}
