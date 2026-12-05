import { Body, Controller, Delete, Get, Header, Param, Post, Put } from '@nestjs/common';
import {
  EVERY_STAFF_ROLE,
  REGISTER_ADMIN_ROLES,
  createZoneSchema,
  updateZoneSchema,
  type CreateZoneInput,
  type UpdateZoneInput,
} from '@mechanization/shared-schemas';
import { ZonesService } from '../../application/features/zones/zones.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';
import { Feature } from '../decorators/feature.decorator';

/**
 * Sits under `t/:tenantSlug` like every other tenant-scoped controller — that
 * prefix is what `TenantMiddleware` binds to, so a zone route outside it would
 * run with no tenant-scoped Prisma client at all.
 */
@Feature('cadastre')
@Controller('t/:tenantSlug/zones')
export class ZonesController {
  constructor(private readonly zones: ZonesService) {}

  /**
   * Every sector with its parcel count. Reading sectors is part of reading
   * the map, so every staff role may.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get()
  async list() {
    return { zones: await this.zones.list() };
  }

  /**
   * The zone overlay both maps draw. Served from the API rather than as a static
   * asset like the cadastre layers: zone membership changes whenever an admin
   * saves the editor, where the cadastre changes only on a manual re-import.
   *
   * Not cached at the HTTP layer for the same reason — an admin who saves a
   * sector expects to see it on the map immediately, and the expensive part
   * (dissolving member parcels) is already memoised per zone in the service.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get('geojson')
  @Header('Cache-Control', 'no-store')
  async geojson(@CurrentTenant('slug') tenantSlug: string) {
    return this.zones.buildGeoJson(tenantSlug);
  }

  @Roles(...EVERY_STAFF_ROLE)
  @Get(':id')
  async get(@Param('id', new UuidPipe()) id: string) {
    return this.zones.get(id);
  }

  /**
   * SUPER_ADMIN and ADMINISTRATIVE_OFFICER for the writes below: sectors
   * decide which inspector is accountable for which parcels and how coverage
   * is reported, so redrawing them is an administrative act rather than
   * day-to-day case work — which is the clerical role's remit, not the
   * inspector's. Deletion stays SUPER_ADMIN only: it is the one write that
   * cannot be corrected by drawing the boundary again.
   */
  @Roles(...REGISTER_ADMIN_ROLES)
  @Post()
  async create(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(createZoneSchema)) body: CreateZoneInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.zones.create(tenantSlug, body, actor);
  }

  @Roles(...REGISTER_ADMIN_ROLES)
  @Put(':id')
  async update(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateZoneSchema)) body: UpdateZoneInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.zones.update(tenantSlug, id, body, actor);
  }

  @Roles('SUPER_ADMIN')
  @Delete(':id')
  async remove(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentActor() actor: StaffActor,
  ) {
    await this.zones.remove(tenantSlug, id, actor);
    return { deleted: true };
  }
}
