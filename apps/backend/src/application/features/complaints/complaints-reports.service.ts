import {
  COMPLAINT_PHOTO_MAX_BYTES,
  type AssignComplaintInput,
  type ChangeComplaintStatusInput,
  type ComplaintCounts,
  type ComplaintFieldError,
  type ComplaintNearbyReport,
  type ComplaintPriority,
  type ComplaintReplyInput,
  type ComplaintReportDetail,
  type ComplaintReportPage,
  type ComplaintStage,
  type ComplaintStatsView,
  type EditComplaintInput,
  type MergeComplaintInput,
} from '@mechanization/shared-schemas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ValidationError } from '../../../domain/errors/domain-error';
import { DAY3ATI_COMPLAINTS, type Day3atiComplaints } from '../../../domain/interfaces/day3ati-complaints.interface';
import type { Day3atiLanguage } from '../../../domain/interfaces/day3ati-integration.interface';
import { readAll } from '../day3ati/day3ati-reading';
import { sniffNewsMedia } from '../news/news-media-sniff';
import { COMPLAINTS_MANAGE, officerCall, readOrUnavailable } from './complaints-call';
import { emitComplaintsChanged, type ComplaintsActor } from './complaints-changes';
import { planStatsPeriod } from './complaints-stats.plan';
import {
  toCounts,
  toNearbyReport,
  toReportDetail,
  toReportPage,
  toStatsView,
  type FileLink,
} from './complaints-views';

const REPORTS = `${COMPLAINTS_MANAGE}/reports`;

/** A photo is re-encoded in the background and a big file crosses a slow link: well past the ten-second default. */
const UPLOAD_TIMEOUT_MS = 90_000;

/** What the queue is narrowed by; each filter optional and combined (D3-404). */
export interface ComplaintReportsQuery {
  stage?: ComplaintStage;
  statusId?: string;
  categoryId?: string;
  teamId?: string;
  /** The assignee's Day3ati id. */
  assigneeId?: string;
  priority?: ComplaintPriority;
  overdue?: boolean;
  /** A reference («C-0042», «42») or words of the title or description. */
  q?: string;
  cursor?: string;
  limit: number;
}

/**
 * The residents' reports on Day3ati, handled here as the signed-in officer
 * (D3-404 to D3-407): the queue and its counts, one report with its photos,
 * place, timeline and rating, and the acts on it — status, assignment, edit,
 * replies, merging a duplicate and the «after» photo.
 *
 * Nothing is stored on our side: a report, its words and its photos are the
 * resident's and stay on Day3ati. Each act Day3ati accepted leaves an audit row
 * (`complaints.changed`, Tier 2) under the report with ids and switches, never
 * a title, a reply or a name. Day3ati decides what a report's state allows; a
 * refusal arrives as a `COMPLAINTS_*` code.
 */
@Injectable()
export class ComplaintsReportsService {
  private readonly logger = new Logger(ComplaintsReportsService.name);

  constructor(
    @Inject(DAY3ATI_COMPLAINTS) private readonly complaints: Day3atiComplaints,
    private readonly events: EventEmitter2,
  ) {}

  /** One page of the queue, newest first. */
  async list(query: ComplaintReportsQuery, who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintReportPage> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: REPORTS,
      query: { ...query },
    });
    return this.read(toReportPage(body, this.fileLink), 'report page');
  }

  /** Reports per stage, and the open ones past their due date: the tabs' numbers. */
  async counts(who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintCounts> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: `${REPORTS}/counts`,
    });
    return this.read(toCounts(body), 'count answer');
  }

  async get(id: string, who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintReportDetail> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: `${REPORTS}/${encodeURIComponent(id)}`,
    });
    return this.read(toReportDetail(body, this.fileLink), 'report');
  }

  /** The numbers of a period, in days on the municipality's calendar (D3-408). */
  async stats(
    days: { from?: string; to?: string },
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintStatsView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: `${COMPLAINTS_MANAGE}/stats`,
      query: planStatsPeriod(days),
    });
    return this.read(toStatsView(body), 'statistics answer');
  }

  /** Open reports within about 100 m: likely the same problem. */
  async nearby(id: string, who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintNearbyReport[]> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: `${REPORTS}/${encodeURIComponent(id)}/nearby`,
    });
    return this.read(readAll(body, toNearbyReport), 'nearby list');
  }

  async edit(
    id: string,
    input: EditComplaintInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const report = await this.act(id, 'PUT', '', input, who, language);
    this.changed(who, 'COMPLAINT_EDITED', id, { categoryId: input.categoryId, priority: input.priority });
    return report;
  }

  async changeStatus(
    id: string,
    input: ChangeComplaintStatusInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const report = await this.act(id, 'PUT', '/status', input, who, language);
    this.changed(who, 'COMPLAINT_STATUS_CHANGED', id, {
      statusId: input.statusId,
      stage: report.status.stage,
      replied: input.publicReply !== null,
    });
    return report;
  }

  async assign(
    id: string,
    input: AssignComplaintInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const report = await this.act(id, 'PUT', '/assignment', input, who, language);
    this.changed(who, 'COMPLAINT_ASSIGNED', id, { teamId: input.teamId, day3atiUserId: input.userId });
    return report;
  }

  async reply(
    id: string,
    input: ComplaintReplyInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const report = await this.act(id, 'POST', '/replies', input, who, language);
    // Who read it, never what it said.
    this.changed(who, 'COMPLAINT_REPLIED', id, { isPublic: input.isPublic });
    return report;
  }

  /** Closes this report as a duplicate of another, which carries on. */
  async merge(
    id: string,
    input: MergeComplaintInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const report = await this.act(id, 'POST', '/merge', input, who, language);
    this.changed(who, 'COMPLAINT_MERGED', id, { intoId: input.intoId });
    return report;
  }

  /**
   * An «after» photo of the fix (D3-407). The type is read from the bytes, never
   * the name or the declared type, and the size is held to the task's limit
   * here, before anything travels; Day3ati receives a name of ours. Day3ati
   * answers 202 and prepares the photo in the background (`processing`, then
   * `ready` or `failed`): the screen reads the report again.
   */
  async addPhoto(
    id: string,
    file: Buffer | undefined,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const sniffed = file ? sniffNewsMedia(file) : null;
    if (!file || !sniffed || sniffed.kind !== 'photo') {
      throw photoRefusal('complaints.unsupported_photo', 'The file is not a photo Day3ati takes');
    }
    if (file.length > COMPLAINT_PHOTO_MAX_BYTES) {
      throw photoRefusal('complaints.photo_too_large', 'The photo is larger than a report takes');
    }

    const form = new FormData();
    form.set('Photo', new Blob([new Uint8Array(file)], { type: sniffed.mimeType }), `photo${sniffed.extension}`);
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'POST',
      path: `${REPORTS}/${encodeURIComponent(id)}/photos`,
      form,
      timeoutMs: UPLOAD_TIMEOUT_MS,
    });
    const report = this.read(toReportDetail(body, this.fileLink), 'report with its new photo');
    this.changed(who, 'COMPLAINT_PHOTO_ADDED', id, { photos: report.resolutionPhotos.length });
    return report;
  }

  /** One act on a report; each answers the report as it now stands. */
  private async act(
    id: string,
    method: 'PUT' | 'POST',
    suffix: '' | '/status' | '/assignment' | '/replies' | '/merge',
    input: unknown,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintReportDetail> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method,
      path: `${REPORTS}/${encodeURIComponent(id)}${suffix}`,
      body: input,
    });
    return this.read(toReportDetail(body, this.fileLink), 'report');
  }

  /** Day3ati's photo links, made loadable (`fileUrl`). */
  private readonly fileLink: FileLink = (value) => this.complaints.fileUrl(value);

  private read<T>(value: T | null, what: string): T {
    return readOrUnavailable(this.logger, value, what);
  }

  private changed(who: ComplaintsActor, action: string, reportId: string, after: Record<string, unknown>): void {
    emitComplaintsChanged(this.events, who, { action, entityType: 'ComplaintReport', entityId: reportId, after });
  }
}

/** A photo refused, shown under the file box with the code Day3ati would have used. */
function photoRefusal(code: ComplaintFieldError['code'] & string, message: string): ValidationError {
  const field: ComplaintFieldError = { path: 'photo', message: code, code };
  return new ValidationError({ code: 'COMPLAINTS_INVALID_INPUT', message, details: [field] });
}
