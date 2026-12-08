import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type BuildingFilter,
  buildingFilterSchema,
  CENSUS_WORKLIST_ROLES,
  type ConfirmVacancyInput,
  confirmVacancySchema,
  type CorrectBuildingParcelInput,
  correctBuildingParcelSchema,
  type CreateBuildingInput,
  createBuildingSchema,
  type CreateDamageAssessmentInput,
  createDamageAssessmentSchema,
  type EndOccupancyInput,
  endOccupancySchema,
  type EndVacancyInput,
  endVacancySchema,
  EVERY_STAFF_ROLE,
  FEE_EXEMPTION_GRANT_ROLES,
  type LinkOccupancyOwnerInput,
  linkOccupancyOwnerSchema,
  type LogVisitInput,
  logVisitSchema,
  REGISTER_WRITE_ROLES,
  type ResizeUnitSpanInput,
  resizeUnitSpanSchema,
  type SaveBuildingMatrixInput,
  saveBuildingMatrixSchema,
  type SetOwnerBillingInput,
  setOwnerBillingSchema,
  type SetUnitFeeExemptionInput,
  setUnitFeeExemptionSchema,
  type UnitBlueprint,
  unitBlueprintSchema,
  type UpdateUnitInput,
  updateUnitSchema,
  type UpsertOccupancyInput,
  upsertOccupancySchema,
  type UpsertUnitInput,
  upsertUnitSchema,
  type WorklistQuery,
  worklistQuerySchema,
} from '@mechanization/shared-schemas';
import { BuildingsService } from '../../application/features/buildings/buildings.service';
import { UnitsService } from '../../application/features/buildings/units.service';
import { UnitVisitsService } from '../../application/features/buildings/unit-visits.service';
import { DamageService } from '../../application/features/buildings/damage.service';
import { ParcelCorrectionService } from '../../application/features/buildings/parcel-correction.service';
import { OwnerBillingService } from '../../application/features/buildings/owner-billing.service';
import { FeeExemptionService } from '../../application/features/buildings/fee-exemption.service';
import { AuditService } from '../../application/features/audit/audit.service';
import { TenancyService } from '../../application/features/citizens/tenancy.service';
import { OwnershipService } from '../../application/features/citizens/ownership.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentUser } from '../decorators/current-user.decorator';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import type { SessionClaims } from '../../application/features/identity/identity.service';
import { UuidPipe } from '../pipes/uuid.pipe';
import { queryLimit, queryOffset } from './query-params';
import { APP_CONFIG } from '../../application/common/app.config';
import { Feature } from '../decorators/feature.decorator';

/**
 * The building census.
 *
 * Sits under `t/:tenantSlug` like every other tenant-scoped controller — that
 * prefix is what `TenantMiddleware` binds to, so a route outside it would run
 * with no tenant-scoped Prisma client at all.
 *
 * **Reads are open to every staff role.** A building's code and survey state is
 * what a collector needs to find a door and an accountant needs to read an
 * invoice's breakdown; withholding it would only send them to ask someone else.
 *
 * **Writes are the field roles plus the administrative one**, matching
 * `CasesController` exactly rather than `ZonesController`: creating a building
 * and logging a case are the same afternoon's work by the same people. AUDITOR
 * and ACCOUNTANT are read-only here as they are everywhere in the register.
 *
 * **Deletion is SUPER_ADMIN only**, matching zones — it is the one write that
 * cannot be corrected by doing it again, and the service refuses it outright
 * once anyone has been recorded as living in the building.
 */
/*
 * Reads are `EVERY_STAFF_ROLE`, writes `REGISTER_WRITE_ROLES`, the collection
 * worklists `CENSUS_WORKLIST_ROLES` — one copy each, in
 * `@mechanization/shared-schemas` (`role-sets.ts`), mirrored by the dashboard.
 */

@Feature('buildings')
@Controller('t/:tenantSlug/buildings')
export class BuildingsController {
  constructor(
    private readonly buildings: BuildingsService,
    private readonly damage: DamageService,
    private readonly parcelCorrection: ParcelCorrectionService,
    private readonly tenancy: TenancyService,
    private readonly ownership: OwnershipService,
    private readonly audit: AuditService,
    private readonly ownerBilling: OwnerBillingService,
    private readonly feeExemption: FeeExemptionService,
    private readonly units: UnitsService,
    private readonly unitVisitsService: UnitVisitsService,
  ) {}

  /**
   * «سجل التعديلات» — what was changed on this building and its units, by
   * whom, from what to what, and why. Everyone who can read the building; changes
   * only (see `AuditService.history`).
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get(':id/history')
  history(@Param('id', new UuidPipe()) id: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    return this.audit.history({
      entityType: 'Building',
      entityId: id,
      limit: queryLimit(limit, APP_CONFIG.pagination.history.default, APP_CONFIG.pagination.history.max),
      offset: queryOffset(offset),
    });
  }

  /** The census ledger — filters compose, and every one of them is optional. */
  @Roles(...EVERY_STAFF_ROLE)
  @Get()
  async list(@Query(new ZodValidationPipe(buildingFilterSchema)) query: BuildingFilter) {
    return this.buildings.list(query);
  }

  /**
   * What the ledger's filter selects may offer — read off the census itself.
   *
   * **Declared before `:id`.** Nest matches routes in declaration order, so
   * below it this path would be swallowed by the parameterised route and
   * arrive as a lookup for a building whose id is the literal string
   * "filter-options".
   *
   * Same roles as the ledger: a filter offering values the reader cannot then
   * apply is a worse answer than no filter at all.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get('filter-options')
  async filterOptions() {
    return this.buildings.filterOptions();
  }

  /**
   * «وحدات غير ممسوحة» — units with no survey answer and nobody recorded on
   * them, in the buildings the viewer added; admins see everyone's, and may
   * narrow to one officer or to work whose officer is gone (`owner`). Declared
   * before `:id` for the reason `filter-options` is.
   */
  @Roles(...CENSUS_WORKLIST_ROLES)
  @Get('unsurveyed-units')
  async unsurveyedUnits(
    @Query(new ZodValidationPipe(worklistQuerySchema)) query: WorklistQuery,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.buildings.unsurveyedUnits(query, actor);
  }

  /**
   * «بانتظار إعادة الكشف» — flats and structures read «غير صالحة للسكن»,
   * waiting for the visit after repair that releases their fee hold. The
   * officer who recorded each reading sees it; admins see everyone's.
   */
  @Roles(...CENSUS_WORKLIST_ROLES)
  @Get('reinspections')
  async reinspections(
    @Query(new ZodValidationPipe(worklistQuerySchema)) query: WorklistQuery,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.buildings.reinspections(query, actor);
  }

  /**
   * «شغور بحاجة إلى تأكيد» (BF-2A) — flats that read «شاغرة» or «قيد الإنجاز»
   * with no «تأكيد الشغور» this calendar year, whose occupancy fee is held until
   * one is made. The officer of a lapsed confirmation, or of the building, sees
   * it; admins see everyone's.
   */
  @Roles(...CENSUS_WORKLIST_ROLES)
  @Get('vacancies-to-confirm')
  async vacanciesToConfirm(
    @Query(new ZodValidationPipe(worklistQuerySchema)) query: WorklistQuery,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.buildings.vacanciesToConfirm(query, actor);
  }

  /** One building with its whole unit matrix and each unit's occupants. */
  @Roles(...EVERY_STAFF_ROLE)
  @Get(':id')
  async get(@Param('id', new UuidPipe()) id: string) {
    return this.buildings.get(id);
  }

  /**
   * Every observation ever recorded about this structure, newest first —
   * including its units' own readings, since "top three floors gone, ground
   * floor shop still trading" is two rows about one building.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get(':id/damage')
  async damageHistory(@Param('id', new UuidPipe()) id: string) {
    const [current, history] = await Promise.all([
      this.damage.currentLevel(id),
      this.damage.history(id),
    ]);
    return { current, history };
  }

  @Roles(...REGISTER_WRITE_ROLES)
  @Post()
  async create(
    @Body(new ZodValidationPipe(createBuildingSchema)) body: CreateBuildingInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.buildings.create(body, actor);
  }

  /**
   * The building editor's save: the shell and the matrix difference in one
   * transaction, all or nothing — or, with `dryRun`, what it would do.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post(':id/matrix-save')
  async saveMatrix(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(saveBuildingMatrixSchema)) body: SaveBuildingMatrixInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.units.saveMatrix(id, body, actor);
  }

  /**
   * What «تصحيح رقم العقار» to `parcelNumber` would do — the new code, the
   * structures already on that parcel, whether the pin falls inside it, and
   * which citizen cards and cases follow — before anything is asked.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Get(':id/parcel-correction')
  async parcelCorrectionPreview(
    @Param('id', new UuidPipe()) id: string,
    @Query(new ZodValidationPipe(correctBuildingParcelSchema.pick({ parcelNumber: true })))
    query: Pick<CorrectBuildingParcelInput, 'parcelNumber'>,
  ) {
    return this.parcelCorrection.preview(id, query.parcelNumber);
  }

  /**
   * «تصحيح رقم العقار». Anyone who can edit a building may, with a reason —
   * the reason and the full before/after go on the audit row.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post(':id/parcel-correction')
  async correctParcel(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(correctBuildingParcelSchema)) body: CorrectBuildingParcelInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.parcelCorrection.correct(id, body, actor);
  }

  @Roles('SUPER_ADMIN')
  @Delete(':id')
  async remove(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    await this.buildings.remove(id, actor);
    return { deleted: true };
  }

  // ───────────────────────────  The unit matrix  ───────────────────────────

  /**
   * Fills the matrix from a blueprint. Additive and idempotent — a floor that
   * already holds the requested number of units is topped up to it, never
   * doubled, so a re-tap on a slow connection cannot invent flats.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post(':id/units/generate')
  async generateUnits(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(unitBlueprintSchema)) body: UnitBlueprint,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.units.generateUnits(id, body, actor);
  }

  @Roles(...REGISTER_WRITE_ROLES)
  @Post(':id/units')
  async addUnit(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(upsertUnitSchema)) body: UpsertUnitInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.units.addUnit(id, body, actor);
  }

  /**
   * Corrects one unit. Not nested under its building: a unit id is unique on
   * its own, and requiring the building in the path would let a caller pass a
   * pair that disagree — which the handler would then have to decide about.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Patch('units/:unitId')
  async updateUnit(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(updateUnitSchema)) body: UpdateUnitInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.units.updateUnit(unitId, body, actor);
  }

  /**
   * «تعديل عرض الوحدة» — moves a unit's edges on the matrix. Its own route
   * rather than `startCol`/`endCol` on the PATCH above: a resize also pins the
   * floor's unpositioned neighbours, and refuses drawing over one.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Patch('units/:unitId/span')
  async resizeUnitSpan(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(resizeUnitSpanSchema)) body: ResizeUnitSpanInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.units.resizeUnitSpan(unitId, body, actor);
  }

  /**
   * Removes a flat the matrix says exists and the street does not.
   *
   * Not nested under its building for the same reason `PATCH` is not. Held to
   * `REGISTER_WRITE_ROLES` rather than `SUPER_ADMIN` — unlike deleting a whole building,
   * this is a survey correction an officer makes standing in the stairwell, and
   * the service refuses it the moment anything has been recorded against the
   * unit. The narrowing that matters is in the guards, not the role.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Delete('units/:unitId')
  async deleteUnit(@Param('unitId', new UuidPipe()) unitId: string, @CurrentActor() actor: StaffActor) {
    await this.units.deleteUnit(unitId, actor);
    return { deleted: true };
  }

  // ─────────────────────────  «تأكيد الشغور»  ─────────────────────────

  /**
   * Records that a unit was found empty, and what says so.
   *
   * Its own route rather than a `PATCH units/:id` carrying two statuses, which
   * is what it used to be: this exempts the owner from the occupancy fee, so it
   * asks for a basis and keeps a record that can be lifted. `updateUnit` now
   * refuses the pair outright and points here.
   *
   * A write, so the field roles — the person who found the flat empty is the
   * person standing at it.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post('units/:unitId/vacancy')
  async confirmVacancy(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(confirmVacancySchema)) body: ConfirmVacancyInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.unitVisitsService.confirmVacancy(unitId, body, actor);
  }

  /**
   * Lifts the vacancy standing on a unit — available at any time.
   *
   * `DELETE` would be the wrong verb twice over: nothing is deleted (the
   * confirmation is closed and kept, like an ended occupancy), and the action
   * takes a body — the reason decides what the unit goes back to.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post('units/:unitId/vacancy/end')
  async endVacancy(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(endVacancySchema)) body: EndVacancyInput,
    @CurrentUser() user: SessionClaims,

    @CurrentActor() actor: StaffActor,
  ) {
    return this.unitVisitsService.endVacancy(unitId, body, actor);
  }

  // ─────────────────────  «توزيع الرسم على المالكين»  ─────────────────────

  /**
   * How a flat with several owners is billed: split equally (the default), by
   * أسهم, or by one responsible owner (migration 0075; the user's decision,
   * 2026-10-07). A write, so the field roles — the officer who recorded the
   * owners is the one who hears which of them pays.
   *
   * `PUT`: the body is the whole choice, and saving the same one twice writes
   * nothing. `mode: null` withdraws a choice, back to the equal split.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Feature('fees')
  @Put('units/:unitId/owner-billing')
  async setOwnerBilling(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(setOwnerBillingSchema)) body: SetOwnerBillingInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.ownerBilling.set(unitId, body, actor);
  }

  /**
   * «معفاة من الرسوم» — grants (`reason` set) or lifts (`reason` null) a unit's
   * exemption from every fee (migration 0077): the mosque on a waqf parcel, a
   * public building. SUPER_ADMIN only — it takes the unit off every bill, for
   * everyone who holds it, which is an office decision and not a survey one.
   * Since 0104 it also takes the council's decision number and a last day, and
   * a lift needs its reason; each grant, amendment and lift writes the unit's
   * period (`unit_fee_exemptions`). Answers the unit as the whitelist shows it.
   */
  @Roles(...FEE_EXEMPTION_GRANT_ROLES)
  @Feature('fees')
  @Put('units/:unitId/fee-exemption')
  async setFeeExemption(
    @Param('unitId', new UuidPipe()) unitId: string,
    @Body(new ZodValidationPipe(setUnitFeeExemptionSchema)) body: SetUnitFeeExemptionInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.feeExemption.set(unitId, body, actor);
  }

  // ────────────────────────────  Occupancy  ────────────────────────────

  /**
   * Records who is in a unit — and closes whatever case was waiting to find
   * out, which is why the response says how many closed. Silently resolving
   * someone else's case is how a dispatch list stops being believed.
   *
   * Through `TenancyService`, so a مستأجر or شاغل بتسامح and the owner they hold
   * the flat from are recorded and linked as one write.
   */
  /**
   * «مراجعة حالة الوحدات» — settles every flat whose records disagree and opens
   * a «تعارض في حالة الوحدة» case on each one a person must decide. SUPER_ADMIN
   * only: it writes across the whole register at once.
   */
  @Roles('SUPER_ADMIN')
  @Post('units/status-review')
  async settleAllUnits(@CurrentActor() actor: StaffActor) {
    return this.buildings.settleAllUnits(actor);
  }

  @Roles(...REGISTER_WRITE_ROLES)
  @Post('occupancies')
  async recordOccupancy(
    @Body(new ZodValidationPipe(upsertOccupancySchema)) body: UpsertOccupancyInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.tenancy.recordOccupancy(body, actor);
  }

  /**
   * «ربط بالمالك» — which of the flat's recorded owners a tenant already on it
   * holds it from. An owner recorded after the tenant needs the officer's
   * confirmation; see `LandlordLinkService.linkRecordedOwner`.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post('occupancies/:occupancyId/owner-link')
  async linkOccupancyOwner(
    @Param('occupancyId', new UuidPipe()) occupancyId: string,
    @Body(new ZodValidationPipe(linkOccupancyOwnerSchema)) body: LinkOccupancyOwnerInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.tenancy.linkOccupancyOwner(
      occupancyId,
      body.landlordCitizenId,
      actor,
      body.confirmRecordedAfter ?? false,
    );
  }

  /**
   * Ends a spell without deleting it — the history is the point (D2).
   *
   * A مستأجر's or شاغل بتسامح's spell is a tenancy ending, and goes through
   * `TenancyService` — the same operation «إنهاء الإيجار» runs from their file —
   * so their card ends with it, their owner link follows the reason, and the
   * flat is given the status the officer says it has now. An owner's spell keeps
   * its own path.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Patch('occupancies/:occupancyId/end')
  async endOccupancy(
    @Param('occupancyId', new UuidPipe()) occupancyId: string,
    @Body(new ZodValidationPipe(endOccupancySchema)) body: EndOccupancyInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.tenancy.endOccupancy(
      occupancyId,
      {
        reason: body.reason,
        endedAt: body.toDate,
        afterStatus: body.afterStatus,
        vacancyBasis: body.vacancyBasis,
        vacancyNotes: body.vacancyNotes,
        newOwnerId: body.newOwnerId,
      },
      actor,
    );
  }

  /**
   * What ending an owner's spell would touch — the same preview «إنهاء الملكية»
   * reads from the owner's file, reached from the flat. Refused, with the way
   * out, when the owner's card covers the whole structure without naming flats.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Get('occupancies/:occupancyId/ownership-preview')
  ownershipPreview(@Param('occupancyId', new UuidPipe()) occupancyId: string) {
    return this.ownership.previewOccupancy(occupancyId);
  }

  // ──────────────────────────────  Visits  ──────────────────────────────

  /**
   * Logs one attempt and moves the unit to what it found.
   *
   * A write, so the field roles — this is the single most common thing an
   * officer does in a stairwell, and routing it through a narrower role would
   * mean the person who knocked cannot record that they knocked.
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post('visits')
  async logVisit(
    @Body(new ZodValidationPipe(logVisitSchema)) body: LogVisitInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.unitVisitsService.logVisit(body, actor);
  }

  // ──────────────────────────────  Damage  ──────────────────────────────

  /**
   * Appends one observation. There is no update and no delete, deliberately:
   * a building that was unsafe in 2024 and repaired in 2026 is two facts, and
   * the first is what a compensation claim rests on (D3).
   */
  @Roles(...REGISTER_WRITE_ROLES)
  @Post('damage')
  async recordDamage(
    @Body(new ZodValidationPipe(createDamageAssessmentSchema)) body: CreateDamageAssessmentInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.damage.record(body, actor);
  }
}
