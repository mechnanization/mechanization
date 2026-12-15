import { DASHBOARD_READ_ROLES, FEATURE_KEYS, type StaffRole } from '@mechanization/shared-schemas';
import type { BuildingsService } from '../../application/features/buildings/buildings.service';
import type { ReportingService } from '../../application/features/reporting/reporting.service';
import { DashboardController } from './dashboard.controller';

/**
 * `GET dashboard/analytics` answers every reader from one cached object, so who sees the
 * `manager` section is settled here, from the caller's own role and the municipality's
 * features. The cache itself: dashboard-stats.integration.spec.ts.
 */
describe('DashboardController.analytics', () => {
  const cached = {
    census: { unitsTotal: 1 },
    manager: { units: { byStatus: { VACANT: 1 } }, collection: { byYear: [] }, requests: { open: 1 } },
  };
  const reporting = { getAnalytics: async () => cached };
  const controller = new DashboardController(reporting as unknown as ReportingService, {} as BuildingsService);
  const readAs = (role: StaffRole, features: readonly string[] = FEATURE_KEYS) =>
    controller.analytics(features, { id: 'x', role });

  it.each(DASHBOARD_READ_ROLES)('%s: the manager section is for the administrator and the viewer', async (role) => {
    const answer = await readAs(role);
    expect(answer.census).toEqual(cached.census);
    if (role === 'AUDITOR') expect(answer).not.toHaveProperty('manager');
    else expect(answer.manager).toEqual(cached.manager);
  });

  it('leaves out the part of a feature that is off', async () => {
    const answer = await readAs('VIEWER', FEATURE_KEYS.filter((feature) => feature !== 'requests'));
    expect(Object.keys(answer.manager!)).toEqual(['units', 'collection']);
  });
});
