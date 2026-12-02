import type {
  ComplaintCategoryView,
  ComplaintReorderInput,
  ComplaintSettingsInput,
  ComplaintSettingsView,
  ComplaintStatusView,
  ComplaintTeamInput,
  ComplaintTeamView,
  CreateComplaintCategoryInput,
  CreateComplaintStatusInput,
  UpdateComplaintCategoryInput,
  UpdateComplaintStatusInput,
} from '@mechanization/shared-schemas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DAY3ATI_COMPLAINTS, type Day3atiComplaints } from '../../../domain/interfaces/day3ati-complaints.interface';
import type { Day3atiLanguage } from '../../../domain/interfaces/day3ati-integration.interface';
import { readAll } from '../day3ati/day3ati-reading';
import { COMPLAINTS_MANAGE, officerCall, readOrUnavailable } from './complaints-call';
import { emitComplaintsChanged, type ComplaintsActor, type ComplaintsEntity } from './complaints-changes';
import { toCategoryView, toSettingsView, toStatusView, toTeamView } from './complaints-views';

const CATEGORIES = `${COMPLAINTS_MANAGE}/categories`;
const STATUSES = `${COMPLAINTS_MANAGE}/statuses`;
const TEAMS = `${COMPLAINTS_MANAGE}/teams`;
const SETTINGS = `${COMPLAINTS_MANAGE}/settings`;

/**
 * What a municipality's complaints are set up with on Day3ati (D3-401 to
 * D3-403, D3-408): the problem types residents choose, the statuses a report
 * goes through, the teams and the reporting settings, managed here as the
 * signed-in officer.
 *
 * Nothing is stored on our side. Each call goes to Day3ati through
 * `DAY3ATI_COMPLAINTS`, which adds the officer's token, village and language and
 * turns a refusal into a coded `COMPLAINTS_*` error; answers are read into our
 * own views (`complaints-views.ts`). A change Day3ati accepted leaves an audit
 * row (`complaints.changed`, Tier 2) with ids, keys and switches, never a name.
 *
 * A `PUT` replaces the whole record, so an edit sends every field. A category or
 * a team is switched off, never deleted; a status is removed with a replacement.
 */
@Injectable()
export class ComplaintsSetupService {
  private readonly logger = new Logger(ComplaintsSetupService.name);

  constructor(
    @Inject(DAY3ATI_COMPLAINTS) private readonly complaints: Day3atiComplaints,
    private readonly events: EventEmitter2,
  ) {}

  /* ── Problem types ─────────────────────────────────────────────────── */

  /** Every category in display order, switched-off ones included. */
  async listCategories(who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintCategoryView[]> {
    const body = await this.complaints.request({ ...officerCall(who, language), method: 'GET', path: CATEGORIES });
    return this.read(readAll(body, toCategoryView), 'category list');
  }

  async createCategory(
    input: CreateComplaintCategoryInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintCategoryView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'POST',
      path: CATEGORIES,
      body: input,
    });
    const created = this.read(toCategoryView(body), 'created category');
    this.changed(who, 'COMPLAINT_CATEGORY_CREATED', 'ComplaintCategory', created.id, categoryAfter(created));
    return created;
  }

  async updateCategory(
    id: string,
    input: UpdateComplaintCategoryInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintCategoryView> {
    // Day3ati takes the whole record and ignores the key on an update: it never changes.
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${CATEGORIES}/${encodeURIComponent(id)}`,
      body: { ...input, key: null },
    });
    const updated = this.read(toCategoryView(body), 'updated category');
    this.changed(who, 'COMPLAINT_CATEGORY_UPDATED', 'ComplaintCategory', updated.id, categoryAfter(updated));
    return updated;
  }

  /** The new order, every category once. */
  async reorderCategories(
    input: ComplaintReorderInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintCategoryView[]> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${CATEGORIES}/order`,
      body: input,
    });
    const ordered = this.read(readAll(body, toCategoryView), 'reordered category list');
    // Filed under the municipality: an order belongs to the list, not to one category.
    this.changed(who, 'COMPLAINT_CATEGORIES_REORDERED', 'ComplaintCategory', who.tenantSlug, { ids: input.ids });
    return ordered;
  }

  /* ── Statuses ──────────────────────────────────────────────────────── */

  /** The statuses in progress order; with `includeRetired`, the removed ones kept as history too. */
  async listStatuses(
    includeRetired: boolean,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintStatusView[]> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'GET',
      path: STATUSES,
      query: { includeRetired },
    });
    return this.read(readAll(body, toStatusView), 'status list');
  }

  async createStatus(
    input: CreateComplaintStatusInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintStatusView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'POST',
      path: STATUSES,
      body: input,
    });
    const created = this.read(toStatusView(body), 'created status');
    this.changed(who, 'COMPLAINT_STATUS_CREATED', 'ComplaintStatus', created.id, statusAfter(created));
    return created;
  }

  async updateStatus(
    id: string,
    input: UpdateComplaintStatusInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintStatusView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${STATUSES}/${encodeURIComponent(id)}`,
      body: input,
    });
    const updated = this.read(toStatusView(body), 'updated status');
    this.changed(who, 'COMPLAINT_STATUS_UPDATED', 'ComplaintStatus', updated.id, statusAfter(updated));
    return updated;
  }

  async reorderStatuses(
    input: ComplaintReorderInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintStatusView[]> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${STATUSES}/order`,
      body: input,
    });
    const ordered = this.read(readAll(body, toStatusView), 'reordered status list');
    this.changed(who, 'COMPLAINT_STATUSES_REORDERED', 'ComplaintStatus', who.tenantSlug, { ids: input.ids });
    return ordered;
  }

  /**
   * Removes a status: Day3ati deletes one no report ever had, and otherwise
   * retires it and moves its reports to `replacementId`, an active status of the
   * same stage. The initial status needs one of stage `new`, which becomes
   * initial; the last resolved status cannot go.
   */
  async removeStatus(
    id: string,
    replacementId: string | undefined,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<void> {
    await this.complaints.request({
      ...officerCall(who, language),
      method: 'DELETE',
      path: `${STATUSES}/${encodeURIComponent(id)}`,
      query: { replacementId },
    });
    this.changed(who, 'COMPLAINT_STATUS_REMOVED', 'ComplaintStatus', id, {
      replacementId: replacementId ?? null,
    });
  }

  /* ── Teams ─────────────────────────────────────────────────────────── */

  /** Every team with its members, switched-off teams too. */
  async listTeams(who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintTeamView[]> {
    const body = await this.complaints.request({ ...officerCall(who, language), method: 'GET', path: TEAMS });
    return this.read(readAll(body, toTeamView), 'team list');
  }

  async createTeam(
    input: ComplaintTeamInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintTeamView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'POST',
      path: TEAMS,
      body: input,
    });
    const created = this.read(toTeamView(body), 'created team');
    this.changed(who, 'COMPLAINT_TEAM_CREATED', 'ComplaintTeam', created.id, { isActive: created.isActive });
    return created;
  }

  async updateTeam(
    id: string,
    input: ComplaintTeamInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintTeamView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${TEAMS}/${encodeURIComponent(id)}`,
      body: input,
    });
    const updated = this.read(toTeamView(body), 'updated team');
    this.changed(who, 'COMPLAINT_TEAM_UPDATED', 'ComplaintTeam', updated.id, { isActive: updated.isActive });
    return updated;
  }

  /** Adds a complaints officer, named by their Day3ati id. Safe to repeat. */
  async addMember(
    teamId: string,
    memberId: string,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintTeamView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: `${TEAMS}/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`,
    });
    const team = this.read(toTeamView(body), 'team');
    this.changed(who, 'COMPLAINT_TEAM_MEMBER_ADDED', 'ComplaintTeam', teamId, { day3atiUserId: memberId });
    return team;
  }

  /** Takes someone out of a team. Safe to repeat. */
  async removeMember(
    teamId: string,
    memberId: string,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<void> {
    await this.complaints.request({
      ...officerCall(who, language),
      method: 'DELETE',
      path: `${TEAMS}/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberId)}`,
    });
    this.changed(who, 'COMPLAINT_TEAM_MEMBER_REMOVED', 'ComplaintTeam', teamId, { day3atiUserId: memberId });
  }

  /* ── Reporting settings ────────────────────────────────────────────── */

  async settings(who: ComplaintsActor, language: Day3atiLanguage): Promise<ComplaintSettingsView> {
    const body = await this.complaints.request({ ...officerCall(who, language), method: 'GET', path: SETTINGS });
    return this.read(toSettingsView(body), 'settings answer');
  }

  async saveSettings(
    input: ComplaintSettingsInput,
    who: ComplaintsActor,
    language: Day3atiLanguage,
  ): Promise<ComplaintSettingsView> {
    const body = await this.complaints.request({
      ...officerCall(who, language),
      method: 'PUT',
      path: SETTINGS,
      body: input,
    });
    const saved = this.read(toSettingsView(body), 'saved settings');
    this.changed(who, 'COMPLAINT_SETTINGS_UPDATED', 'ComplaintSettings', who.tenantSlug, {
      freeReportsPerDay: saved.freeReportsPerDay,
      extraReportPrice: saved.extraReportPrice,
      currency: saved.currency,
    });
    return saved;
  }

  private read<T>(value: T | null, what: string): T {
    return readOrUnavailable(this.logger, value, what);
  }

  private changed(
    who: ComplaintsActor,
    action: string,
    entityType: ComplaintsEntity,
    entityId: string,
    after: Record<string, unknown>,
  ): void {
    // After Day3ati accepted it: a refused change leaves no row.
    emitComplaintsChanged(this.events, who, { action, entityType, entityId, after });
  }
}

const categoryAfter = (category: ComplaintCategoryView) => ({ key: category.key, isActive: category.isActive });

const statusAfter = (status: ComplaintStatusView) => ({
  key: status.key,
  stage: status.stage,
  isInitial: status.isInitial,
});
