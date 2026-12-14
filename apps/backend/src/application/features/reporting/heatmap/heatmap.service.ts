import { Injectable } from '@nestjs/common';
import { municipalToday, type Heatmap, type HeatmapLayer, type HeatmapQuery } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { readInTenantSnapshot } from '../../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../../infrastructure/prisma/tenant-schema-ref';
import { withConnectionRetry } from '../../../../infrastructure/prisma/with-connection-retry';
import { NotFoundError } from '../../../common/exceptions';
import { heatmapSquares, minUnitsFor, roundedValue, type HeatmapUnit } from './heatmap-grid';
import { heatmapUnits, overdueTotals, peopleTotal } from './heatmap-queries';

/** A municipality that never saved its settings bills in pounds, as `system_settings.baseCurrency` defaults. */
const DEFAULT_CURRENCY = 'LBP';

type Unplaced = Pick<Heatmap, 'valueWithoutUnit' | 'currency' | 'otherCurrencies'>;

/** The dashboard's heat map (docs/dashboard-statistics.md). Not cached: the answer depends on the filters. */
@Injectable()
export class HeatmapService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /** One snapshot, so what is placed and the total it is taken from cannot disagree. */
  read(query: HeatmapQuery): Promise<Heatmap> {
    return withConnectionRetry(() => readInTenantSnapshot(this.tenantContext, () => this.compute(query)));
  }

  private async compute({ layer, unitTypeIds, min }: HeatmapQuery): Promise<Heatmap> {
    const { prisma: db, schemaName } = this.tenantContext;
    const today = municipalToday();
    const minUnits = minUnitsFor(layer, await this.baseTypesOf(unitTypeIds), min);
    const settings = await db.systemSettings.findFirst({ select: { baseCurrency: true } });
    const currency = settings?.baseCurrency ?? DEFAULT_CURRENCY;

    const units = await heatmapUnits(db, tenantSchemaRef(schemaName), layer, today, currency);
    const chosen = unitTypeIds.length === 0 ? units : units.filter((unit) => unit.typeId !== null && unitTypeIds.includes(unit.typeId));
    return { ...heatmapSquares(chosen, layer, minUnits), minUnits, ...(await this.unplaced(layer, units, today, currency)) };
  }

  private async baseTypesOf(unitTypeIds: string[]): Promise<string[]> {
    if (unitTypeIds.length === 0) return [];
    const types = await this.tenantContext.prisma.unitTypeEntry.findMany({
      where: { id: { in: unitTypeIds } },
      select: { baseType: true },
    });
    if (types.length !== unitTypeIds.length) {
      throw new NotFoundError({ code: 'UNIT_TYPE_NOT_FOUND', message: 'A unit type the heat map is filtered by does not exist.' });
    }
    return types.map((type) => type.baseType);
  }

  /** The town's total less what stands on its counted units, before any type is chosen. */
  private async unplaced(layer: HeatmapLayer, units: readonly HeatmapUnit[], today: string, currency: string): Promise<Unplaced> {
    const db = this.tenantContext.prisma;
    const S = tenantSchemaRef(this.tenantContext.schemaName);
    const placed = units.reduce((sum, unit) => sum + unit.value, 0);
    if (layer === 'people') {
      return { valueWithoutUnit: (await peopleTotal(db, S)) - placed, currency: null, otherCurrencies: [] };
    }
    if (layer === 'arrears') {
      const totals = await overdueTotals(db, S, today);
      const overdue = totals.find((row) => row.currency === currency)?.overdue ?? 0;
      return {
        valueWithoutUnit: roundedValue(overdue - placed),
        currency,
        otherCurrencies: totals.filter((row) => row.currency !== currency),
      };
    }
    return { valueWithoutUnit: 0, currency: null, otherCurrencies: [] };
  }
}
