'use client';

import { createContext, useContext } from 'react';
import type { UnitTypeView } from '@mechanization/shared-schemas';

/**
 * The municipality's active «أنواع الوحدات», for the «نوع الوحدة» pickers on a citizen's cards (BF-23).
 *
 * A context rather than a prop: the list is read once by the page that holds the session
 * (`CitizenEditor`, through `useUnitTypes`, which keeps it on the device for an inspector with no
 * network) and is needed four components down, in `UnitFields` and the منزل card. Empty — the
 * default, a list not loaded yet, or a device that never fetched it — the pickers offer the bases
 * alone and send no id, which the server files under each base's system type, keeping a type a line
 * already has on that base.
 */
const CardUnitTypesContext = createContext<readonly UnitTypeView[]>([]);

export const CardUnitTypesProvider = CardUnitTypesContext.Provider;

export function useCardUnitTypes(): readonly UnitTypeView[] {
  return useContext(CardUnitTypesContext);
}
