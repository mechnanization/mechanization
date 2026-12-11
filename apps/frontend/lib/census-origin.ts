import type { BuildingDetail } from '@/lib/api-client';

/**
 * Where a registration opened from the census came from (FX-08, D3-684): the building behind
 * `?buildingId=`, and the flat behind `?unitId=` when it is one of that building's units.
 *
 * Kept as the server sent both numbers, so the rule that picks one is applied in one place
 * (`censusOriginNumbers`) and not where the fetch resolves.
 */
export interface CensusOrigin {
  building: { code: string; postedNumber: string | null };
  unit: { unitCode: string; postedNumber: string | null } | null;
}

/**
 * The origin of a census arrival, from the building the editor fetched.
 *
 * A `unitId` that names none of the building's units (a stale link, a unit deleted since) gives
 * the building alone, as an arrival from the building itself does.
 */
export function censusOriginOf(
  building: Pick<BuildingDetail, 'code' | 'postedNumber' | 'units'>,
  unitId: string | undefined,
): CensusOrigin {
  const unit = unitId ? building.units.find((row) => row.id === unitId) : undefined;
  return {
    building: { code: building.code, postedNumber: building.postedNumber },
    unit: unit ? { unitCode: unit.unitCode, postedNumber: unit.postedNumber } : null,
  };
}

/** D14: the number painted on the wall when there is one, else the system's code. */
function painted(postedNumber: string | null, code: string): string {
  const posted = postedNumber?.trim();
  return posted ? posted : code;
}

/**
 * The numbers the chip shows: each the painted number when there is one, else the system's code
 * (D14, and the answer to FX-P1's Q3 on D3-684). The unit follows the same rule.
 */
export function censusOriginNumbers(origin: CensusOrigin): { building: string; unit: string | null } {
  return {
    building: painted(origin.building.postedNumber, origin.building.code),
    unit: origin.unit ? painted(origin.unit.postedNumber, origin.unit.unitCode) : null,
  };
}
