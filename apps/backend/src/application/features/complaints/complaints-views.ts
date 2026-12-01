import {
  COMPLAINT_EVENT_TYPE,
  COMPLAINT_PHOTO_STATUS,
  COMPLAINT_PRIORITY,
  COMPLAINT_SOURCE,
  COMPLAINT_STAGE,
  COMPLAINT_TONE,
  type ComplaintCategoryStats,
  type ComplaintCategorySummary,
  type ComplaintCategoryView,
  type ComplaintCounts,
  type ComplaintLocation,
  type ComplaintNearbyReport,
  type ComplaintPersonRef,
  type ComplaintPhotoView,
  type ComplaintReportDetail,
  type ComplaintReportListItem,
  type ComplaintReportPage,
  type ComplaintSettingsView,
  type ComplaintStatsView,
  type ComplaintStatusSummary,
  type ComplaintStatusView,
  type ComplaintTeamMember,
  type ComplaintTeamRef,
  type ComplaintTeamView,
  type ComplaintTimelineEntry,
} from '@mechanization/shared-schemas';
import { instant, isObject, localizedName, readAll, wholeNumber } from '../day3ati/day3ati-reading';

/**
 * Day3ati's complaints answers, read into the views our screens take.
 *
 * Only the fields a screen uses are picked, so a field Day3ati adds later (an
 * avatar, a placeholder for a decoder this portal lacks) never reaches a
 * browser by accident. A photo's link goes through the port's `fileUrl`
 * (`FileLink`), which makes Day3ati's own paths absolute and drops anything
 * else. An answer that is not what the contract says is `null`, and the caller
 * turns that into «Complaints is unavailable».
 */

/** How a photo's link is read: `Day3atiVillageCalls.fileUrl`. */
export type FileLink = (link: unknown) => string | null;

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

/** A required date-time. */
function required(value: unknown): string | null {
  const read = instant(value);
  return typeof read === 'string' ? read : null;
}

/** A date-time or none; `undefined` when it is neither. An absent field is none. */
const optionalInstant = (value: unknown): string | null | undefined => instant(value ?? null);

/** A text or none. */
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** A whole number or none; `undefined` when it is neither. */
const optionalWhole = (value: unknown): number | null | undefined =>
  value === null || value === undefined ? null : (wholeNumber(value) ?? undefined);

/** A decimal as Day3ati sends one (a number, or its digits as text). */
function decimal(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) {
    const read = Number(value);
    return Number.isFinite(read) ? read : null;
  }
  return null;
}

const optionalDecimal = (value: unknown): number | null | undefined =>
  value === null || value === undefined ? null : (decimal(value) ?? undefined);

/** An absent object is none; one that is there must be readable. */
function optional<T>(value: unknown, read: (raw: unknown) => T | null): T | null | undefined {
  if (value === null || value === undefined) return null;
  return read(value) ?? undefined;
}

export function toCategoryView(raw: unknown): ComplaintCategoryView | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  const hint = optional(raw.hint, localizedName);
  const sortOrder = wholeNumber(raw.sortOrder);
  const targetResolutionHours = optionalWhole(raw.targetResolutionHours);
  if (
    typeof raw.id !== 'string' ||
    typeof raw.key !== 'string' ||
    !name ||
    hint === undefined ||
    sortOrder === null ||
    !oneOf(COMPLAINT_PRIORITY, raw.defaultPriority) ||
    targetResolutionHours === undefined ||
    typeof raw.requiresPhoto !== 'boolean' ||
    typeof raw.requiresLocation !== 'boolean' ||
    typeof raw.isActive !== 'boolean'
  ) {
    return null;
  }
  return {
    id: raw.id,
    key: raw.key,
    name,
    hint,
    icon: text(raw.icon),
    sortOrder,
    defaultPriority: raw.defaultPriority,
    targetResolutionHours,
    requiresPhoto: raw.requiresPhoto,
    requiresLocation: raw.requiresLocation,
    defaultTeamId: text(raw.defaultTeamId),
    isActive: raw.isActive,
  };
}

export function toStatusView(raw: unknown): ComplaintStatusView | null {
  if (!isObject(raw)) return null;
  const summary = toStatusSummary(raw);
  const sortOrder = wholeNumber(raw.sortOrder);
  const retiredAt = optionalInstant(raw.retiredAt);
  if (!summary || sortOrder === null || typeof raw.isInitial !== 'boolean' || retiredAt === undefined) return null;
  return { ...summary, sortOrder, isInitial: raw.isInitial, retiredAt, replacedById: text(raw.replacedById) };
}

function toStatusSummary(raw: unknown): ComplaintStatusSummary | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  if (
    typeof raw.id !== 'string' ||
    typeof raw.key !== 'string' ||
    !name ||
    !oneOf(COMPLAINT_STAGE, raw.stage) ||
    !oneOf(COMPLAINT_TONE, raw.tone)
  ) {
    return null;
  }
  return { id: raw.id, key: raw.key, name, stage: raw.stage, tone: raw.tone, icon: text(raw.icon) };
}

function toCategorySummary(raw: unknown): ComplaintCategorySummary | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  if (typeof raw.id !== 'string' || typeof raw.key !== 'string' || !name) return null;
  return { id: raw.id, key: raw.key, name, icon: text(raw.icon) };
}

function toTeamRef(raw: unknown): ComplaintTeamRef | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  return typeof raw.id === 'string' && name ? { id: raw.id, name } : null;
}

function toPersonRef(raw: unknown): ComplaintPersonRef | null {
  if (!isObject(raw) || typeof raw.id !== 'string') return null;
  return { id: raw.id, name: text(raw.name) };
}

function toTeamMember(raw: unknown): ComplaintTeamMember | null {
  if (!isObject(raw)) return null;
  const addedAt = required(raw.addedAt);
  if (typeof raw.userId !== 'string' || !addedAt) return null;
  return { userId: raw.userId, displayName: text(raw.displayName), addedAt };
}

export function toTeamView(raw: unknown): ComplaintTeamView | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  const members = readAll(raw.members, toTeamMember);
  if (typeof raw.id !== 'string' || !name || typeof raw.isActive !== 'boolean' || !members) return null;
  return { id: raw.id, name, isActive: raw.isActive, members };
}

function toListItem(raw: unknown, link: FileLink): ComplaintReportListItem | null {
  if (!isObject(raw)) return null;
  const status = toStatusSummary(raw.status);
  const category = toCategorySummary(raw.category);
  const team = optional(raw.team, toTeamRef);
  const assignee = optional(raw.assignee, toPersonRef);
  const dueAt = optionalInstant(raw.dueAt);
  const submittedAt = required(raw.submittedAt);
  const updatedAt = required(raw.updatedAt);
  if (
    typeof raw.id !== 'string' ||
    typeof raw.reference !== 'string' ||
    typeof raw.title !== 'string' ||
    !status ||
    !category ||
    !oneOf(COMPLAINT_PRIORITY, raw.priority) ||
    team === undefined ||
    assignee === undefined ||
    dueAt === undefined ||
    typeof raw.isOverdue !== 'boolean' ||
    !submittedAt ||
    !updatedAt
  ) {
    return null;
  }
  return {
    id: raw.id,
    reference: raw.reference,
    title: raw.title,
    status,
    category,
    priority: raw.priority,
    team,
    assignee,
    locationLabel: text(raw.locationLabel),
    dueAt,
    isOverdue: raw.isOverdue,
    thumbnailUrl: link(raw.thumbnailUrl),
    submittedAt,
    updatedAt,
  };
}

/** One page of the queue: its reports, and the cursor of the next page when there is one. */
export function toReportPage(raw: unknown, link: FileLink): ComplaintReportPage | null {
  if (!isObject(raw)) return null;
  const items = readAll(raw.items, (item) => toListItem(item, link));
  if (!items) return null;
  if (raw.nextCursor !== undefined && raw.nextCursor !== null && typeof raw.nextCursor !== 'string') return null;
  return { items, nextCursor: typeof raw.nextCursor === 'string' && raw.nextCursor !== '' ? raw.nextCursor : null };
}

export function toCounts(raw: unknown): ComplaintCounts | null {
  if (!isObject(raw)) return null;
  const fresh = wholeNumber(raw.new);
  const inProgress = wholeNumber(raw.inProgress);
  const resolved = wholeNumber(raw.resolved);
  const rejected = wholeNumber(raw.rejected);
  const overdue = wholeNumber(raw.overdue);
  if (fresh === null || inProgress === null || resolved === null || rejected === null || overdue === null) return null;
  return { new: fresh, inProgress, resolved, rejected, overdue };
}

function toLocation(raw: unknown): ComplaintLocation | null {
  if (!isObject(raw)) return null;
  const latitude = decimal(raw.latitude);
  const longitude = decimal(raw.longitude);
  if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, label: text(raw.label) };
}

function toPhotoView(raw: unknown, link: FileLink): ComplaintPhotoView | null {
  if (!isObject(raw)) return null;
  const width = optionalWhole(raw.width);
  const height = optionalWhole(raw.height);
  if (typeof raw.id !== 'string' || !oneOf(COMPLAINT_PHOTO_STATUS, raw.status) || width === undefined || height === undefined) {
    return null;
  }
  return {
    id: raw.id,
    status: raw.status,
    url: link(raw.url),
    thumbnailUrl: link(raw.thumbnailUrl),
    width,
    height,
    failureCode: text(raw.failureCode),
  };
}

function toTimelineEntry(raw: unknown): ComplaintTimelineEntry | null {
  if (!isObject(raw)) return null;
  const fromStatus = optional(raw.fromStatus, toStatusSummary);
  const toStatus = optional(raw.toStatus, toStatusSummary);
  const actor = optional(raw.actor, toPersonRef);
  const createdAt = required(raw.createdAt);
  if (
    typeof raw.id !== 'string' ||
    !oneOf(COMPLAINT_EVENT_TYPE, raw.type) ||
    typeof raw.isPublic !== 'boolean' ||
    fromStatus === undefined ||
    toStatus === undefined ||
    actor === undefined ||
    !createdAt
  ) {
    return null;
  }
  return { id: raw.id, type: raw.type, body: text(raw.body), isPublic: raw.isPublic, fromStatus, toStatus, actor, createdAt };
}

const toMergedRef = (raw: unknown): { id: string; reference: string } | null =>
  isObject(raw) && typeof raw.id === 'string' && typeof raw.reference === 'string'
    ? { id: raw.id, reference: raw.reference }
    : null;

/** Everything about one report. The reporter's name is the only thing about the resident that is passed on. */
export function toReportDetail(raw: unknown, link: FileLink): ComplaintReportDetail | null {
  if (!isObject(raw)) return null;
  const status = toStatusSummary(raw.status);
  const category = toCategorySummary(raw.category);
  const team = optional(raw.team, toTeamRef);
  const assignee = optional(raw.assignee, toPersonRef);
  const reporter = toPersonRef(raw.reporter);
  const location = optional(raw.location, toLocation);
  const photo = optional(raw.photo, (value) => toPhotoView(value, link));
  const resolutionPhotos = readAll(raw.resolutionPhotos, (value) => toPhotoView(value, link));
  const timeline = readAll(raw.timeline, toTimelineEntry);
  const mergedInto = optional(raw.mergedInto, toMergedRef);
  const dueAt = optionalInstant(raw.dueAt);
  const submittedAt = required(raw.submittedAt);
  const firstResponseAt = optionalInstant(raw.firstResponseAt);
  const resolvedAt = optionalInstant(raw.resolvedAt);
  const closedAt = optionalInstant(raw.closedAt);
  const rating = optionalWhole(raw.rating);
  if (
    typeof raw.id !== 'string' ||
    typeof raw.reference !== 'string' ||
    typeof raw.title !== 'string' ||
    !status ||
    !category ||
    !oneOf(COMPLAINT_PRIORITY, raw.priority) ||
    !oneOf(COMPLAINT_SOURCE, raw.source) ||
    team === undefined ||
    assignee === undefined ||
    !reporter ||
    location === undefined ||
    photo === undefined ||
    !resolutionPhotos ||
    !timeline ||
    mergedInto === undefined ||
    dueAt === undefined ||
    typeof raw.isOverdue !== 'boolean' ||
    !submittedAt ||
    firstResponseAt === undefined ||
    resolvedAt === undefined ||
    closedAt === undefined ||
    rating === undefined
  ) {
    return null;
  }
  return {
    id: raw.id,
    reference: raw.reference,
    title: raw.title,
    description: text(raw.description),
    status,
    category,
    priority: raw.priority,
    source: raw.source,
    team,
    assignee,
    reporter,
    location,
    photo,
    resolutionPhotos,
    timeline,
    mergedInto,
    dueAt,
    isOverdue: raw.isOverdue,
    submittedAt,
    firstResponseAt,
    resolvedAt,
    closedAt,
    rating,
    ratingComment: text(raw.ratingComment),
  };
}

export function toNearbyReport(raw: unknown): ComplaintNearbyReport | null {
  if (!isObject(raw)) return null;
  const status = toStatusSummary(raw.status);
  const distanceMeters = decimal(raw.distanceMeters);
  const submittedAt = required(raw.submittedAt);
  if (
    typeof raw.id !== 'string' ||
    typeof raw.reference !== 'string' ||
    typeof raw.title !== 'string' ||
    !status ||
    distanceMeters === null ||
    !submittedAt
  ) {
    return null;
  }
  return { id: raw.id, reference: raw.reference, title: raw.title, status, distanceMeters, submittedAt };
}

export function toSettingsView(raw: unknown): ComplaintSettingsView | null {
  if (!isObject(raw)) return null;
  const freeReportsPerDay = optionalWhole(raw.freeReportsPerDay);
  const extraReportPrice = decimal(raw.extraReportPrice);
  if (
    freeReportsPerDay === undefined ||
    extraReportPrice === null ||
    typeof raw.currency !== 'string' ||
    typeof raw.paymentsAvailable !== 'boolean'
  ) {
    return null;
  }
  return { freeReportsPerDay, extraReportPrice, currency: raw.currency, paymentsAvailable: raw.paymentsAvailable };
}

function toCategoryStats(raw: unknown): ComplaintCategoryStats | null {
  if (!isObject(raw)) return null;
  const name = localizedName(raw.name);
  const submitted = wholeNumber(raw.submitted);
  const resolved = wholeNumber(raw.resolved);
  const openNow = wholeNumber(raw.openNow);
  if (typeof raw.categoryId !== 'string' || typeof raw.key !== 'string' || !name) return null;
  if (submitted === null || resolved === null || openNow === null) return null;
  return { categoryId: raw.categoryId, key: raw.key, name, submitted, resolved, openNow };
}

export function toStatsView(raw: unknown): ComplaintStatsView | null {
  if (!isObject(raw)) return null;
  const from = required(raw.from);
  const to = required(raw.to);
  const openNew = wholeNumber(raw.openNew);
  const openInProgress = wholeNumber(raw.openInProgress);
  const overdue = wholeNumber(raw.overdue);
  const submitted = wholeNumber(raw.submitted);
  const resolved = wholeNumber(raw.resolved);
  const rejected = wholeNumber(raw.rejected);
  const ratings = wholeNumber(raw.ratings);
  const averageFirstResponseHours = optionalDecimal(raw.averageFirstResponseHours);
  const averageResolutionHours = optionalDecimal(raw.averageResolutionHours);
  const averageRating = optionalDecimal(raw.averageRating);
  const byCategory = readAll(raw.byCategory, toCategoryStats);
  if (
    !from ||
    !to ||
    openNew === null ||
    openInProgress === null ||
    overdue === null ||
    submitted === null ||
    resolved === null ||
    rejected === null ||
    ratings === null ||
    averageFirstResponseHours === undefined ||
    averageResolutionHours === undefined ||
    averageRating === undefined ||
    !byCategory
  ) {
    return null;
  }
  return {
    from,
    to,
    openNew,
    openInProgress,
    overdue,
    submitted,
    resolved,
    rejected,
    averageFirstResponseHours,
    averageResolutionHours,
    averageRating,
    ratings,
    byCategory,
  };
}
