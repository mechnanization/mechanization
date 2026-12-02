'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  COMPLAINT_FIELD_ERROR_CODES,
  COMPLAINT_PHOTOS_MAX,
  COMPLAINT_PRIORITY,
  COMPLAINT_REPORTS_PAGE_DEFAULT,
  COMPLAINT_STAGE,
  COMPLAINT_STATS_MAX_DAYS,
  isCalendarDay,
  municipalDaysAgo,
  municipalToday,
  type ComplaintCategoryView,
  type ComplaintCounts,
  type ComplaintFieldError,
  type ComplaintNearbyReport,
  type ComplaintOfficer,
  type ComplaintPriority,
  type ComplaintReportDetail,
  type ComplaintReportListItem,
  type ComplaintReportPage,
  type ComplaintSettingsView,
  type ComplaintStage,
  type ComplaintStatsView,
  type ComplaintStatusView,
  type ComplaintTeamView,
  type ComplaintText,
  type ComplaintTone,
  type ComplaintTeamInput,
  type ComplaintsAvailability,
  type UpdateComplaintCategoryInput,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  getComplaintCategories,
  getComplaintCounts,
  getComplaintOfficers,
  getComplaintReport,
  getComplaintReports,
  getComplaintSettings,
  getComplaintStats,
  getComplaintStatuses,
  getComplaintTeams,
  getComplaintsAvailability,
  getNearbyComplaints,
  logApiError,
  type ComplaintReportFilters,
} from './api-client';
import { newsName } from './news';
import { COMPLAINTS_OFFICER_ROLES, hasRole } from './staff-roles';
import { useStaffQuery } from './use-staff-query';

/*
 * «الشكاوى» on Day3ati: the rules the complaints screens share, and their reads.
 *
 * Day3ati keeps every report, category, status, team and setting; our API calls
 * it as the signed-in officer. The pure rules are at the top, tested in
 * `complaints.test.ts`; the hooks below read through `useStaffQuery`, each key
 * naming the municipality.
 */

/** A name or a hint in the page's language, and Arabic where nobody wrote that one. */
export function complaintText(text: ComplaintText, locale: string): string {
  return newsName(text, locale);
}

/* ── Who sees the screens ─────────────────────────────────────────────── */

/**
 * Whether the «الشكاوى» row is offered: only when Day3ati has said Complaints is
 * on for the municipality, the account is switched on to handle complaints, and
 * Day3ati has accepted it. Shut by default, as the News rows are: «not known
 * yet» is not a yes.
 */
export function complaintsRowsShown(
  availability: Pick<ComplaintsAvailability, 'enabled' | 'officer' | 'provisioned'> | undefined,
): boolean {
  return availability?.enabled === true && availability.officer && availability.provisioned;
}

/** What a complaints page shows: the screen, or why it cannot be used. */
export type ComplaintsGate = 'ready' | 'off' | 'notOfficer' | 'notReady';

export function complaintsGate(availability: ComplaintsAvailability): ComplaintsGate {
  if (!availability.enabled) return 'off';
  if (!availability.officer) return 'notOfficer';
  return availability.provisioned ? 'ready' : 'notReady';
}

/* ── How a report reads ───────────────────────────────────────────────── */

/** A status badge's colour. The status's name carries the state; the colour only repeats it (COL-3). */
export function complaintToneVariant(
  tone: ComplaintTone,
): 'soft-muted' | 'soft-info' | 'soft-warning' | 'soft-success' | 'soft-destructive' {
  switch (tone) {
    case 'neutral':
      return 'soft-muted';
    case 'info':
      return 'soft-info';
    case 'warning':
      return 'soft-warning';
    case 'success':
      return 'soft-success';
    case 'danger':
      return 'soft-destructive';
  }
}

/** A priority badge's colour: only the two that ask for attention are coloured. */
export function complaintPriorityVariant(
  priority: ComplaintPriority,
): 'soft-muted' | 'soft-warning' | 'soft-destructive' {
  switch (priority) {
    case 'urgent':
      return 'soft-destructive';
    case 'high':
      return 'soft-warning';
    case 'normal':
    case 'low':
      return 'soft-muted';
  }
}

/** A report still being worked on: new or in progress. */
export function isOpenStage(stage: ComplaintStage): boolean {
  return stage === 'new' || stage === 'inProgress';
}

/** Whether Day3ati is still preparing one of the report's photos, so it is read again soon. */
export function anyPhotoProcessing(report: Pick<ComplaintReportDetail, 'photo' | 'resolutionPhotos'>): boolean {
  return (
    report.photo?.status === 'processing' || report.resolutionPhotos.some((photo) => photo.status === 'processing')
  );
}

/** Whether another «after» photo fits: Day3ati keeps five a report, and a failed one is not kept. */
export function mayAddResolutionPhoto(report: Pick<ComplaintReportDetail, 'resolutionPhotos'>): boolean {
  return report.resolutionPhotos.filter((photo) => photo.status !== 'failed').length < COMPLAINT_PHOTOS_MAX;
}

/* ── The queue ────────────────────────────────────────────────────────── */

/**
 * The queue's tabs (D3-426): each stage, the open reports past their due date,
 * and every report. «جديدة» first, because that is where a resident's report
 * arrives.
 */
export const COMPLAINT_QUEUE_TABS = ['new', 'inProgress', 'overdue', 'resolved', 'rejected', 'all'] as const;
export type ComplaintQueueTab = (typeof COMPLAINT_QUEUE_TABS)[number];

/** What the queue's address holds (`useUrlState`); the search term stays in the tab (`useTabSearch`). */
export interface ComplaintQueueValues {
  tab: ComplaintQueueTab;
  status: string;
  category: string;
  team: string;
  assignee: string;
  priority: ComplaintPriority | '';
}

/** The API's filters for what the queue shows: a tab is a stage, or «overdue», or neither. */
export function complaintQueueFilters(values: ComplaintQueueValues, search: string): ComplaintReportFilters {
  const stage = (COMPLAINT_STAGE as readonly string[]).includes(values.tab) ? (values.tab as ComplaintStage) : undefined;
  return {
    stage,
    overdue: values.tab === 'overdue' ? true : undefined,
    statusId: values.status || undefined,
    categoryId: values.category || undefined,
    teamId: values.team || undefined,
    assigneeId: values.assignee || undefined,
    priority: (COMPLAINT_PRIORITY as readonly string[]).includes(values.priority)
      ? (values.priority as ComplaintPriority)
      : undefined,
    q: search.trim() || undefined,
  };
}

/** The number a tab carries, from the counts; null for «الكل», which Day3ati does not count apart. */
export function complaintTabCount(counts: ComplaintCounts, tab: ComplaintQueueTab): number {
  if (tab === 'all') return counts.new + counts.inProgress + counts.resolved + counts.rejected;
  return counts[tab];
}

/** The statuses a tab can be narrowed to: its stage's, or every active one. In progress order. */
export function statusesOfTab(statuses: readonly ComplaintStatusView[], tab: ComplaintQueueTab): ComplaintStatusView[] {
  const stage = (COMPLAINT_STAGE as readonly string[]).includes(tab) ? (tab as ComplaintStage) : null;
  return inProgressOrder(statuses.filter((status) => status.retiredAt === null && (!stage || status.stage === stage)));
}

/** The most pages the queue grows to by «عرض المزيد»: past that, a filter finds a report faster. */
export const COMPLAINT_QUEUE_MAX_PAGES = 25;

/**
 * How often the queue and its counts are re-read while the page is open, so a
 * report sent from the residents' app shows within seconds. Per page on screen:
 * a longer list is re-read less often, so the requests stay as many.
 */
const COMPLAINT_QUEUE_REFRESH_MS = 15_000;

/**
 * The first `pages` pages of the queue, each asked with the cursor the one before
 * answered. A report that moved down a page between two reads is kept once, as
 * the first read of it said.
 */
export async function readComplaintPages(
  read: (cursor: string | undefined) => Promise<ComplaintReportPage>,
  pages: number,
): Promise<ComplaintReportPage> {
  const items = new Map<string, ComplaintReportListItem>();
  let cursor: string | undefined;
  let nextCursor: string | null = null;
  for (let page = 0; page < pages; page += 1) {
    const answer = await read(cursor);
    for (const item of answer.items) if (!items.has(item.id)) items.set(item.id, item);
    nextCursor = answer.nextCursor;
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  return { items: [...items.values()], nextCursor };
}

/* ── Ordering the setup lists ─────────────────────────────────────────── */

/** Statuses as a report goes through them: stage by stage, each in its own order. */
export function inProgressOrder(statuses: readonly ComplaintStatusView[]): ComplaintStatusView[] {
  return [...statuses].sort(
    (a, b) =>
      COMPLAINT_STAGE.indexOf(a.stage) - COMPLAINT_STAGE.indexOf(b.stage) ||
      a.sortOrder - b.sortOrder ||
      a.id.localeCompare(b.id),
  );
}

export type MoveDirection = 'up' | 'down';

/** `items` with the one at `id` swapped with its neighbour in `direction`, or null when it has none. */
function swapped<T extends { id: string }>(
  items: readonly T[],
  id: string,
  direction: MoveDirection,
  sameGroup: (a: T, b: T) => boolean = () => true,
): T[] | null {
  const from = items.findIndex((item) => item.id === id);
  const to = from + (direction === 'up' ? -1 : 1);
  const moving = items[from];
  const other = items[to];
  if (!moving || !other || !sameGroup(moving, other)) return null;
  const next = [...items];
  next[from] = other;
  next[to] = moving;
  return next;
}

/**
 * The category order after moving one up or down: every category, switched-off
 * ones too, as Day3ati asks (`complaints.order_mismatch` otherwise). Null when it
 * is already at that end.
 */
export function categoryOrderAfterMove(
  categories: readonly ComplaintCategoryView[],
  id: string,
  direction: MoveDirection,
): string[] | null {
  const ordered = [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  return swapped(ordered, id, direction)?.map((category) => category.id) ?? null;
}

/**
 * The status order after moving one up or down within its stage: every active
 * status once, as Day3ati asks. A status never leaves its stage.
 */
export function statusOrderAfterMove(
  statuses: readonly ComplaintStatusView[],
  id: string,
  direction: MoveDirection,
): string[] | null {
  const active = inProgressOrder(statuses.filter((status) => status.retiredAt === null));
  return swapped(active, id, direction, (a, b) => a.stage === b.stage)?.map((status) => status.id) ?? null;
}

/*
 * Day3ati's `PUT` replaces the whole record, so an edit — a switch included —
 * sends every field the record has, with what changed on top.
 */

export function categoryUpdateOf(
  category: ComplaintCategoryView,
  patch: Partial<UpdateComplaintCategoryInput> = {},
): UpdateComplaintCategoryInput {
  return {
    nameAr: category.name.ar,
    nameEn: category.name.en ?? null,
    nameFr: category.name.fr ?? null,
    hintAr: category.hint?.ar || null,
    hintEn: category.hint?.en ?? null,
    hintFr: category.hint?.fr ?? null,
    icon: category.icon,
    defaultPriority: category.defaultPriority,
    targetResolutionHours: category.targetResolutionHours,
    requiresPhoto: category.requiresPhoto,
    requiresLocation: category.requiresLocation,
    defaultTeamId: category.defaultTeamId,
    isActive: category.isActive,
    ...patch,
  };
}

export function teamInputOf(team: ComplaintTeamView, patch: Partial<ComplaintTeamInput> = {}): ComplaintTeamInput {
  return {
    nameAr: team.name.ar,
    nameEn: team.name.en ?? null,
    nameFr: team.name.fr ?? null,
    isActive: team.isActive,
    ...patch,
  };
}

/* ── Statistics ───────────────────────────────────────────────────────── */

export const COMPLAINT_STATS_PRESETS = ['30d', '90d', '365d', 'custom'] as const;
export type ComplaintStatsPreset = (typeof COMPLAINT_STATS_PRESETS)[number];

const PRESET_DAYS: Record<Exclude<ComplaintStatsPreset, 'custom'>, number> = { '30d': 30, '90d': 90, '365d': 365 };

/** The days a preset covers, today included, on the municipality's calendar. */
export function statsPeriodOf(
  preset: ComplaintStatsPreset,
  custom: { from: string; to: string },
  now: Date = new Date(),
): { from: string; to: string } {
  if (preset === 'custom') return custom;
  return { from: municipalDaysAgo(PRESET_DAYS[preset] - 1, now), to: municipalToday(now) };
}

/** Why a chosen period cannot be asked for, before it is sent; the server and Day3ati check it again. */
export function statsPeriodProblem(period: { from: string; to: string }): 'missing' | 'order' | 'tooLong' | null {
  const { from, to } = period;
  if (!isCalendarDay(from) || !isCalendarDay(to)) return 'missing';
  if (from > to) return 'order';
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return days > COMPLAINT_STATS_MAX_DAYS ? 'tooLong' : null;
}

/** An average time as people say it: hours up to two days, days beyond. Null when there is nothing to average. */
export function durationOfHours(hours: number | null): { unit: 'hours' | 'days'; value: number } | null {
  if (hours === null || !Number.isFinite(hours)) return null;
  const rounded = (value: number) => Math.round(value * 10) / 10;
  return hours < 48 ? { unit: 'hours', value: rounded(hours) } : { unit: 'days', value: rounded(hours / 24) };
}

/* ── Private photo links ──────────────────────────────────────────────── */

/** The link a picture is drawn from, and whether the browser has loaded it. */
export interface ShownLink {
  url: string;
  loaded: boolean;
}

/**
 * Which link a picture loads. Day3ati's private links (`/api/v1/files/private/…`)
 * expire within minutes, by a time it does not publish, and a new one is written on
 * every read. So a link is never kept to be loaded later: until the picture has
 * loaded, it takes the newest the last read gave. Once loaded, the browser holds
 * the picture and asks for nothing more, so that one stays on screen; otherwise
 * every re-read of the queue would load every picture again.
 */
export function shownLink(shown: ShownLink | null, latest: string | null): ShownLink | null {
  if (!latest) return null;
  if (shown?.loaded) return shown;
  return shown?.url === latest ? shown : { url: latest, loaded: false };
}

/* ── Refusals ─────────────────────────────────────────────────────────── */

/** The words for the field refusals Day3ati names by code, in the page's language. */
export type ComplaintFieldWording = Readonly<Record<keyof typeof COMPLAINT_FIELD_ERROR_CODES, string>>;

/** The words for every field refusal (`complaints.fieldErrors`). */
export function useComplaintFieldWording(): ComplaintFieldWording {
  const t = useTranslations('complaints.fieldErrors');
  return {
    'complaints.category_key_taken': t('categoryKeyTaken'),
    'complaints.invalid_key': t('invalidKey'),
    'complaints.invalid_icon': t('invalidIcon'),
    'complaints.name_required': t('nameRequired'),
    'complaints.unsupported_photo': t('unsupportedPhoto'),
    'complaints.photo_too_large': t('photoTooLarge'),
    'complaints.too_many_photos': t('tooManyPhotos'),
    'complaints.invalid_period': t('invalidPeriod'),
    'complaints.invalid_settings': t('invalidSettings'),
  };
}

/**
 * What a refused complaints form says under each field: `{ key: '…' }`. A
 * refusal Day3ati names by code is worded by us; any other field error is
 * Day3ati's own sentence, in the language the screen asked for. A refusal with no
 * field in it gives `{}` and is shown as the form's own alert.
 */
export function complaintFieldErrors(caught: unknown, wording: ComplaintFieldWording): Record<string, string> {
  if (!(caught instanceof ApiRequestError)) return {};
  const details = caught.payload.details;
  if (!Array.isArray(details)) return {};

  const fields: Record<string, string> = {};
  for (const detail of details as ComplaintFieldError[]) {
    if (typeof detail?.path !== 'string' || detail.path in fields) continue;
    const worded = detail.code ? wording[detail.code] : undefined;
    fields[detail.path] = worded ?? detail.message;
  }
  return fields;
}

/* ── Writes ───────────────────────────────────────────────────────────── */

/**
 * One write at a time from a complaints control (STA-4): a ref checked and set
 * before the busy state, so a double press sends once. A refusal is kept for the
 * control to show, unless `onRefused` takes it (a form wording its fields).
 * Answers whether the write went through.
 */
export function useComplaintWrite(fallback: string) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = useCallback(
    async (write: () => Promise<void>, onRefused?: (caught: unknown) => boolean): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(true);
      setFailure(null);
      try {
        await write();
        return true;
      } catch (caught) {
        logApiError(caught);
        // The refusal's own words, already in the page's language (TXT-6).
        if (!onRefused?.(caught)) setFailure(caught instanceof Error ? caught.message : fallback);
        return false;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [fallback],
  );

  return { busy, failure, run, clearFailure: useCallback(() => setFailure(null), []) };
}

/* ── Reads ────────────────────────────────────────────────────────────── */

/** The query keys, each naming the municipality; a write invalidates the ones it changes. */
export const complaintKeys = {
  availability: (tenant: string) => ['complaints-availability', tenant] as const,
  queue: (tenant: string) => ['complaint-queue', tenant] as const,
  counts: (tenant: string) => ['complaint-counts', tenant] as const,
  report: (tenant: string, id: string) => ['complaint-report', tenant, id] as const,
  nearby: (tenant: string) => ['complaint-nearby', tenant] as const,
  categories: (tenant: string) => ['complaint-categories', tenant] as const,
  statuses: (tenant: string) => ['complaint-statuses', tenant] as const,
  teams: (tenant: string) => ['complaint-teams', tenant] as const,
  officers: (tenant: string) => ['complaint-officers', tenant] as const,
  settings: (tenant: string) => ['complaint-settings', tenant] as const,
  stats: (tenant: string) => ['complaint-stats', tenant] as const,
};

interface ReadOptions {
  locale: string;
  errorMessage: string;
}

/**
 * Whether Complaints is on for this municipality and this account, read once per
 * session. Only a role that may be switched on asks; the others are never shown
 * the screens.
 */
export function useComplaintsAvailability(
  tenant: string,
  base: string,
  token: string | null,
  role: string | undefined,
  errorMessage = '',
) {
  const mayAsk = role !== undefined && hasRole(COMPLAINTS_OFFICER_ROLES, role);
  return useStaffQuery<ComplaintsAvailability>({
    queryKey: complaintKeys.availability(tenant),
    queryFn: (accessToken, signal) => getComplaintsAvailability(tenant, accessToken, signal),
    tenant,
    base,
    token: mayAsk ? token : null,
    reference: true,
    errorMessage,
  });
}

/**
 * Whether this read is the page's own re-read (its timer, or the window coming
 * back) rather than the person's act: a re-read is sent as a background request,
 * so an open tab does not keep its user «متصل الآن» all day.
 */
function useRereads() {
  const last = useRef<string | null>(null);
  return useCallback((key: string): boolean => {
    const again = last.current === key;
    last.current = key;
    return again;
  }, []);
}

/** The queue's answer, naming the filters it was read for: a kept previous answer is told apart by them. */
export type ComplaintQueueAnswer = ComplaintReportPage & { filtersKey: string };

/** One set of filters, as a value two answers can be compared by. */
export function complaintFiltersKey(filters: ComplaintReportFilters): string {
  return JSON.stringify(filters);
}

/** The queue's first `pages` pages for one set of filters, re-read while the page is open. */
export function useComplaintQueue(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage, filters, pages }: ReadOptions & { filters: ComplaintReportFilters; pages: number },
) {
  const isReread = useRereads();
  const filtersKey = complaintFiltersKey(filters);
  return useStaffQuery<ComplaintQueueAnswer>({
    queryKey: [...complaintKeys.queue(tenant), filtersKey, pages],
    queryFn: async (accessToken, signal) => {
      const background = isReread(`${filtersKey}:${pages}`);
      const answer = await readComplaintPages(
        (cursor) =>
          getComplaintReports(
            tenant,
            accessToken,
            locale,
            filters,
            { cursor, limit: COMPLAINT_REPORTS_PAGE_DEFAULT },
            signal,
            { background },
          ),
        pages,
      );
      return { ...answer, filtersKey };
    },
    tenant,
    base,
    token,
    // «عرض المزيد» keeps the rows on screen while the next page loads; another filter's rows are not shown (filtersKey).
    keepPrevious: true,
    refreshMs: COMPLAINT_QUEUE_REFRESH_MS * pages,
    errorMessage,
  });
}

/** Reports per stage and the open ones past their due date: the tabs' numbers, re-read with the queue. */
export function useComplaintCounts(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage }: ReadOptions,
) {
  const isReread = useRereads();
  return useStaffQuery<ComplaintCounts>({
    queryKey: complaintKeys.counts(tenant),
    queryFn: (accessToken, signal) =>
      getComplaintCounts(tenant, accessToken, locale, signal, { background: isReread(tenant) }),
    tenant,
    base,
    token,
    refreshMs: COMPLAINT_QUEUE_REFRESH_MS,
    errorMessage,
  });
}

/** How often an open report is read again, and how often while a photo is being prepared. */
const COMPLAINT_REPORT_REFRESH_MS = 60_000;
const COMPLAINT_PHOTO_POLL_MS = 3_000;

/**
 * One report, read fresh each time it is opened (it is about to be acted on, and
 * its photo links expire), again every minute, and every few seconds while a
 * photo is being prepared.
 */
export function useComplaintReport(
  tenant: string,
  base: string,
  token: string | null,
  reportId: string,
  { locale, errorMessage }: ReadOptions,
) {
  const isReread = useRereads();
  const [refreshMs, setRefreshMs] = useState(COMPLAINT_REPORT_REFRESH_MS);
  const query = useStaffQuery<ComplaintReportDetail>({
    queryKey: complaintKeys.report(tenant, reportId),
    queryFn: (accessToken, signal) =>
      getComplaintReport(tenant, accessToken, locale, reportId, signal, { background: isReread(reportId) }),
    tenant,
    base,
    token,
    fresh: true,
    refreshMs,
    errorMessage,
  });
  const processing = query.data ? anyPhotoProcessing(query.data) : false;
  useEffect(() => {
    setRefreshMs(processing ? COMPLAINT_PHOTO_POLL_MS : COMPLAINT_REPORT_REFRESH_MS);
  }, [processing]);
  return query;
}

/**
 * Takes an act's answer — the report as Day3ati now has it — onto the page, and
 * reads the queue, its numbers and the nearby reports again.
 */
export function useApplyReport(tenant: string) {
  const client = useQueryClient();
  return useCallback(
    async (report: ComplaintReportDetail): Promise<void> => {
      // A read already on its way would answer with the report as it was.
      await client.cancelQueries({ queryKey: complaintKeys.report(tenant, report.id) });
      client.setQueryData(complaintKeys.report(tenant, report.id), report);
      void client.invalidateQueries({ queryKey: complaintKeys.queue(tenant) });
      void client.invalidateQueries({ queryKey: complaintKeys.counts(tenant) });
      void client.invalidateQueries({ queryKey: complaintKeys.nearby(tenant) });
    },
    [client, tenant],
  );
}

/** Open reports within about 100 m of one that has a place; asked only while it is open and not merged. */
export function useNearbyComplaints(
  tenant: string,
  base: string,
  token: string | null,
  reportId: string,
  { locale, errorMessage, enabled }: ReadOptions & { enabled: boolean },
) {
  return useStaffQuery<ComplaintNearbyReport[]>({
    queryKey: [...complaintKeys.nearby(tenant), reportId],
    queryFn: (accessToken, signal) => getNearbyComplaints(tenant, accessToken, locale, reportId, signal),
    tenant,
    base,
    token: enabled ? token : null,
    errorMessage,
  });
}

/** Every problem type, switched-off ones too, in display order. */
export function useComplaintCategories(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage }: ReadOptions,
) {
  return useStaffQuery<ComplaintCategoryView[]>({
    queryKey: complaintKeys.categories(tenant),
    queryFn: (accessToken, signal) => getComplaintCategories(tenant, accessToken, locale, signal),
    tenant,
    base,
    token,
    errorMessage,
  });
}

/**
 * Every status, the retired ones too: a report's history names them, and the
 * settings screen lists them. The pickers offer only the active ones.
 */
export function useComplaintStatuses(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage }: ReadOptions,
) {
  return useStaffQuery<ComplaintStatusView[]>({
    queryKey: complaintKeys.statuses(tenant),
    queryFn: (accessToken, signal) => getComplaintStatuses(tenant, accessToken, locale, true, signal),
    tenant,
    base,
    token,
    errorMessage,
  });
}

/** Every team and its members, switched-off teams too. */
export function useComplaintTeams(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage }: ReadOptions,
) {
  return useStaffQuery<ComplaintTeamView[]>({
    queryKey: complaintKeys.teams(tenant),
    queryFn: (accessToken, signal) => getComplaintTeams(tenant, accessToken, locale, signal),
    tenant,
    base,
    token,
    errorMessage,
  });
}

/** The accounts switched on to handle complaints: the assignee filter and a team's candidates. */
export function useComplaintOfficers(tenant: string, base: string, token: string | null, errorMessage: string) {
  return useStaffQuery<ComplaintOfficer[]>({
    queryKey: complaintKeys.officers(tenant),
    queryFn: async (accessToken, signal) => (await getComplaintOfficers(tenant, accessToken, signal)).items,
    tenant,
    base,
    token,
    errorMessage,
  });
}

export function useComplaintSettings(
  tenant: string,
  base: string,
  token: string | null,
  { locale, errorMessage }: ReadOptions,
) {
  return useStaffQuery<ComplaintSettingsView>({
    queryKey: complaintKeys.settings(tenant),
    queryFn: (accessToken, signal) => getComplaintSettings(tenant, accessToken, locale, signal),
    tenant,
    base,
    token,
    errorMessage,
  });
}

/** The numbers of a period; asked only for a period that can be answered. */
export function useComplaintStats(
  tenant: string,
  base: string,
  token: string | null,
  period: { from: string; to: string },
  { locale, errorMessage }: ReadOptions,
) {
  return useStaffQuery<ComplaintStatsView>({
    queryKey: [...complaintKeys.stats(tenant), period.from, period.to],
    queryFn: (accessToken, signal) => getComplaintStats(tenant, accessToken, locale, period, signal),
    tenant,
    base,
    token: statsPeriodProblem(period) ? null : token,
    keepPrevious: true,
    errorMessage,
  });
}
