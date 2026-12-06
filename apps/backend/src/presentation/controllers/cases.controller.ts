import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  CASES_PAGE_DEFAULT,
  CASES_PAGE_MAX,
  CASE_STATUS,
  CASE_TYPE,
  EVERY_STAFF_ROLE,
  REGISTER_WRITE_ROLES,
  createCaseSchema,
  updateCaseSchema,
  type CreateCaseInput,
  type UpdateCaseInput,
} from '@mechanization/shared-schemas';
import { CasesService } from '../../application/features/cases/cases.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { optionalListOf, optionalOneOf, parseDate, queryLimit, queryOffset } from './query-params';
import { UuidPipe } from '../pipes/uuid.pipe';
import { Feature } from '../decorators/feature.decorator';

/**
 * Sits under `t/:tenantSlug` like every other tenant-scoped controller — that
 * prefix is what `TenantMiddleware` binds to, so a route outside it would run
 * with no tenant-scoped Prisma client at all.
 *
 * Write roles match citizen registration exactly (`CitizenController`'s
 * POST/PATCH): a logged case is field data of the same kind, filed by the
 * same people. AUDITOR and ACCOUNTANT keep read access, matching every other
 * read-only surface in the register.
 */
@Feature('cases')
@Controller('t/:tenantSlug/cases')
export class CasesController {
  constructor(private readonly cases: CasesService) {}

  /**
   * `propertyNumber` is what the registration form's "an open case exists
   * here" lookup filters on; `status` narrows to OPEN for that same lookup,
   * or is left off entirely for the cases list's own table.
   *
   * `caseType`, `buildingId` and `unitId` are what the cases page's tabs and
   * the unit matrix's "cases on this flat" panel filter on. Every one is
   * optional and they compose, because the page's controls stack.
   *
   * Paged since PAG-02: `limit` (`CASES_PAGE_DEFAULT`, at most
   * `CASES_PAGE_MAX`) and `offset`, answered as `{ items, total }`. It was
   * every case ever opened on every visit to «الحالات».
   *
   * Since PAG-03 the page narrows here too, so it can ask for one page:
   * `caseTypes` (comma-separated, a queue's group), `zoneId` (a sector),
   * `buildingCode` (part of a code) and `search` (notes, neighbourhood or
   * رقم العقار).
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get()
  async list(
    @Query('propertyNumber') propertyNumber?: string,
    @Query('status') status?: string,
    @Query('caseType') caseType?: string,
    @Query('buildingId', new UuidPipe({ optional: true })) buildingId?: string,
    @Query('unitId', new UuidPipe({ optional: true })) unitId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
    @Query('caseTypes') caseTypes?: string,
    @Query('zoneId', new UuidPipe({ optional: true })) zoneId?: string,
    @Query('buildingCode') buildingCode?: string,
    @Query('search') search?: string,
  ) {
    return this.cases.list(
      {
        propertyNumber,
        status: optionalOneOf(status, CASE_STATUS),
        caseType: optionalOneOf(caseType, CASE_TYPE),
        buildingId,
        unitId,
        // An unparseable date is dropped rather than sent on as `Invalid Date`,
        // which Prisma turns into a 500 for what is a malformed query string.
        from: parseDate(from),
        to: parseDate(to),
        caseTypes: optionalListOf(caseTypes, CASE_TYPE),
        zoneId,
        buildingCode: buildingCode?.trim() || undefined,
        search: search?.trim() || undefined,
      },
      { limit: queryLimit(limit, CASES_PAGE_DEFAULT, CASES_PAGE_MAX), offset: queryOffset(offset) },
    );
  }

  /**
   * The register's figures, over every case and whatever the page's filters:
   * how many by type (the page groups them into its queues), how many are
   * resolved, and how many of those name a citizen (PAG-03). Declared before
   * `:id`, which would otherwise take «summary» as an id.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get('summary')
  async summary() {
    return this.cases.summary();
  }

  @Roles(...EVERY_STAFF_ROLE)
  @Get(':id')
  async get(@Param('id', new UuidPipe()) id: string) {
    return this.cases.get(id);
  }

  @Roles(...REGISTER_WRITE_ROLES)
  @Post()
  async create(
    @Body(new ZodValidationPipe(createCaseSchema)) body: CreateCaseInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.cases.create(body, actor);
  }

  @Roles(...REGISTER_WRITE_ROLES)
  @Patch(':id')
  async update(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateCaseSchema)) body: UpdateCaseInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.cases.update(id, body, actor);
  }

  @Roles('SUPER_ADMIN')
  @Delete(':id')
  async remove(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    await this.cases.remove(id, actor);
    return { deleted: true };
  }
}
