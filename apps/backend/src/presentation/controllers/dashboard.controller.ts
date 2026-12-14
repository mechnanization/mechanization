import { Controller, Get, Header } from '@nestjs/common';
import {
  DASHBOARD_READ_ROLES,
  REGISTER_EXPORT_ROLES,
  MAP_READ_ROLES,
} from '@mechanization/shared-schemas';
import { BuildingsService } from '../../application/features/buildings/buildings.service';
import { ReportingService } from '../../application/features/reporting/reporting.service';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { maskAnalytics } from '../../application/common/feature-masks';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { CoreFeature, Feature } from '../decorators/feature.decorator';

/**
 * The register's overview, and only for the roles accountable for the register.
 *
 * Every figure below counts registrations, properties and their locations —
 * none of it is financial. So COLLECTOR, ACCOUNTANT and ADMINISTRATIVE_OFFICER
 * are deliberately absent rather than accidentally omitted: the accountant's
 * numbers are `fees/summary` and the collector's work is a citizen at a time,
 * and neither job is improved by a municipality-wide view of who is on the
 * register. A role that cannot act on a total does not need to be shown it.
 */
@Feature('reporting')
@Controller('t/:tenantSlug/dashboard')
export class DashboardController {
  constructor(
    private readonly reporting: ReportingService,
    private readonly buildings: BuildingsService,
  ) {}

  /*
    «لوحة التحكم» is an oversight screen, and these two endpoints are the whole
    of it.

    They aggregate the entire municipality — arrears, collection rates,
    household distributions, every officer's output — which is a different
    question from anything a role needs to do its own job. `FIELD_INSPECTOR`
    was on both lists and is not any more: an inspector's figures are their own
    and are served by `StaffController.getMyProfile`, which answers for the
    caller rather than for everybody.

    The `map*` endpoints below deliberately keep their wider lists. They feed
    «الخريطة», a working screen, and narrowing them here would take the map
    away from the collectors and officers who navigate by it.
  */
  @Roles(...DASHBOARD_READ_ROLES)
  @Get('counters')
  async counters() {
    return this.reporting.getDashboardCounters();
  }

  /**
   * Everything the analytics dashboard plots, in one payload.
   *
   * Deliberately one endpoint rather than one per widget: the KPI tiles and
   * the charts have to agree, and separately-cached fetches guarantee a window
   * where a rate computed from one response contradicts a total from another.
   */
  @Roles(...DASHBOARD_READ_ROLES)
  @Get('analytics')
  async analytics(@CurrentTenant('features') features: readonly string[], @CurrentActor() actor: StaffActor) {
    // Masked after the cache (plan §5.4), by feature and by role: one cached answer serves every reader.
    return maskAnalytics(await this.reporting.getAnalytics(), features, actor.role);
  }

  /** Marker coordinates for the MapLibre panel. */
  @Roles(...MAP_READ_ROLES)
  @Feature('cadastre')
  @Get('map')
  async spatial() {
    return { features: await this.reporting.getSpatialData() };
  }

  /**
   * Every building pin, with the three channels the map styles off: what kind
   * of structure it is, how far its survey has got, and what condition it is in.
   *
   * `surveyRollup` is the **worst** status among its units, never the majority
   * (D11) — a block of twelve flats with one nobody answered is not a surveyed
   * building, and colouring it complete hides the one fact the map was drawn to
   * show.
   *
   * Not cached, unlike the counters and analytics beside it. This is the screen
   * a field officer refreshes after recording an occupancy, and a five-minute
   * TTL there reads as "the survey did not save".
   */
  @Roles(...MAP_READ_ROLES)
  @Feature('cadastre')
  @Get('map/buildings')
  @Header('Cache-Control', 'no-store')
  async buildingPins() {
    return { buildings: await this.buildings.mapPins() };
  }

  /**
   * Parcels that actually have citizen registrations, each with everyone
   * attached to it.
   *
   * The fullscreen map draws the whole cadastre from a static GeoJSON and
   * places an interactive marker only on what this returns — so a dot always
   * means there is a citizen record behind it.
   */
  @Roles(...MAP_READ_ROLES)
  @Feature('cadastre')
  @Get('map/parcels')
  async registeredParcels() {
    return { parcels: await this.reporting.getRegisteredParcels() };
  }

  /**
   * Bulk export, `REGISTER_EXPORT_ROLES` — SUPER_ADMIN and AUDITOR: this is
   * the one action that moves every citizen's details out of the audited
   * system and onto someone's laptop. Not «مشاهد فقط»: the leader's account
   * reads on screen and takes nothing away (decision, 2026-10-05). The export
   * itself is recorded with its row count.
   */
  @Roles(...REGISTER_EXPORT_ROLES)
  @CoreFeature()
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="registrations.csv"')
  async exportCsv(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
  ) {
    // The `status` filter is gone with the review workflow — there is one
    // export now, of everything on file.
    const csv = await this.reporting.exportCsv({
      tenantSlug,
      actor,
    });

    // BOM so Excel opens Arabic names as UTF-8 rather than mojibake — without
    // it every export looks corrupted to the staff who requested it.
    return `﻿${csv}`;
  }
}
