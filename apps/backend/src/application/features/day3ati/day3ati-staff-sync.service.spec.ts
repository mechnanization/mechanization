import type { EventEmitter2 } from '@nestjs/event-emitter';
import { Day3atiApiError, type Day3atiIntegration } from '../../../domain/interfaces/day3ati-integration.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { Day3atiStaffSyncService } from './day3ati-staff-sync.service';

describe('Day3atiStaffSyncService', () => {
  const staffRow = (over: Record<string, unknown> = {}) => ({
    kind: 'STAFF',
    role: 'ADMINISTRATIVE_OFFICER',
    isActive: true,
    fullName: 'Rima Haddad',
    ...over,
  });

  const setup = (row: unknown = staffRow(), over: Partial<Day3atiIntegration> = {}) => {
    const integration = {
      isConfigured: true,
      upsertStaff: jest.fn().mockResolvedValue({ userId: null }),
      removeStaff: jest.fn().mockResolvedValue(undefined),
      ...over,
    } as jest.Mocked<Day3atiIntegration>;
    const users = {
      findById: jest.fn().mockResolvedValue(row),
      isStaffHidden: jest.fn().mockResolvedValue(false),
      setDay3atiUserId: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<UserRepository>;
    const events = { emit: jest.fn() } as unknown as jest.Mocked<EventEmitter2>;
    return { integration, users, events, service: new Day3atiStaffSyncService(integration, users, events) };
  };

  const event = (over: Record<string, unknown> = {}) => ({
    tenantSlug: 'albazourieh',
    staffId: 'user-1',
    action: 'STAFF_CREATED',
    ...over,
  });

  it('creates the account for a new editor, from the row and not the event', async () => {
    const { service, integration } = setup();

    await service.sync(event());

    expect(integration.upsertStaff).toHaveBeenCalledWith('albazourieh', 'user-1', {
      displayName: 'Rima Haddad',
      role: 'news_editor',
      language: 'ar',
    });
  });

  it('removes the account when the editor is deactivated', async () => {
    const { service, integration } = setup(staffRow({ isActive: false }));

    await service.sync(event({ action: 'STAFF_DEACTIVATED' }));

    expect(integration.removeStaff).toHaveBeenCalledWith('albazourieh', 'user-1');
  });

  it('does nothing for a citizen row, a missing row, or a role without an account', async () => {
    for (const row of [staffRow({ kind: 'CITIZEN' }), null, staffRow({ role: 'COLLECTOR' })]) {
      const { service, integration } = setup(row);
      await service.sync(event());
      expect(integration.upsertStaff).not.toHaveBeenCalled();
      expect(integration.removeStaff).not.toHaveBeenCalled();
    }
  });

  it('does not even read the account while Day3ati is off', async () => {
    const { service, users } = setup(staffRow(), { isConfigured: false });
    await service.sync(event());
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('never throws into the staff save: a refusing Day3ati and an unreadable account are both swallowed', async () => {
    const refusing = setup(staffRow(), {
      upsertStaff: jest.fn().mockRejectedValue(new Day3atiApiError('integration.role_not_allowed', 'no', 400)),
    });
    await expect(refusing.service.sync(event())).resolves.toBeUndefined();

    const unreadable = setup();
    unreadable.users.findById.mockRejectedValue(new Error('connection reset'));
    await expect(unreadable.service.sync(event())).resolves.toBeUndefined();
    expect(unreadable.integration.upsertStaff).not.toHaveBeenCalled();
  });

  it('stops sending for a municipality Day3ati has no village for', async () => {
    const { service, integration } = setup(staffRow(), {
      upsertStaff: jest.fn().mockRejectedValue(new Day3atiApiError('integration.tenant_not_mapped', 'no', 404)),
    });

    await service.sync(event());
    await service.sync(event({ staffId: 'user-2' }));

    expect(integration.upsertStaff).toHaveBeenCalledTimes(1);
  });

  it('sends one user\'s quick changes in the order they happened', async () => {
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const { service, integration, users } = setup(staffRow());
    users.findById
      .mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => (releaseFirst = resolve));
        return staffRow() as never;
      })
      .mockResolvedValueOnce(staffRow({ isActive: false }) as never);
    integration.upsertStaff.mockImplementation(async () => {
      order.push('upsert');
      return { userId: null };
    });
    integration.removeStaff.mockImplementation(async () => void order.push('remove'));

    const first = service.sync(event());
    const second = service.sync(event({ action: 'STAFF_DEACTIVATED' }));
    // Let the first change reach its (held) read before the second is allowed anywhere near Day3ati.
    await new Promise((resolve) => setImmediate(resolve));
    expect(users.findById).toHaveBeenCalledTimes(1);
    releaseFirst();
    await Promise.all([first, second]);

    expect(order).toEqual(['upsert', 'remove']);
  });

  it('is what the staff.changed listener runs', async () => {
    const { service, integration } = setup();
    await service.onStaffChanged(event());
    expect(integration.upsertStaff).toHaveBeenCalledTimes(1);
  });

  describe('a complaints officer', () => {
    const officerRow = (over: Record<string, unknown> = {}) =>
      staffRow({ role: 'COLLECTOR', handlesComplaints: true, ...over });
    const accepted = () => ({ upsertStaff: jest.fn().mockResolvedValue({ userId: 'd3-user' }) });

    it('keeps Day3ati’s id once Day3ati accepts the account', async () => {
      const { service, users, integration } = setup(officerRow(), accepted());
      await service.sync(event({ action: 'STAFF_UPDATED', changed: ['handlesComplaints'] }));
      expect(integration.upsertStaff).toHaveBeenCalledWith(
        'albazourieh',
        'user-1',
        expect.objectContaining({ role: 'complaints_officer' }),
      );
      expect(users.setDay3atiUserId).toHaveBeenCalledWith('user-1', 'd3-user');
    });

    it('drops the id once the account is removed there', async () => {
      const { service, users } = setup(officerRow({ isActive: false, day3atiUserId: 'd3-user' }));
      await service.sync(event({ action: 'STAFF_DEACTIVATED' }));
      expect(users.setDay3atiUserId).toHaveBeenCalledWith('user-1', null);
    });

    it('writes nothing when the id it holds is the one Day3ati answered', async () => {
      const { service, users } = setup(officerRow({ day3atiUserId: 'd3-user' }), accepted());
      await service.sync(event({ action: 'STAFF_UPDATED', changed: ['firstName'] }));
      expect(users.setDay3atiUserId).not.toHaveBeenCalled();
    });

    it('keeps what it holds when Day3ati refuses the role', async () => {
      const { service, users } = setup(officerRow(), {
        upsertStaff: jest.fn().mockRejectedValue(new Day3atiApiError('integration.role_not_allowed', 'no', 403)),
      });
      await service.sync(event());
      expect(users.setDay3atiUserId).not.toHaveBeenCalled();
    });
  });

  describe('bringInStep: «مزامنة» on the staff page', () => {
    const actor = { id: 'admin-1', role: 'SUPER_ADMIN' as const };
    const officer = () => staffRow({ role: 'COLLECTOR', handlesComplaints: true });

    it('says why Day3ati refused, and files who asked', async () => {
      const { service, events } = setup(officer(), {
        upsertStaff: jest.fn().mockRejectedValue(new Day3atiApiError('integration.role_not_allowed', 'no', 403)),
      });
      await expect(service.bringInStep('albazourieh', 'user-1', actor)).resolves.toEqual({
        outcome: 'failed',
        code: 'integration.role_not_allowed',
      });
      expect(events.emit).toHaveBeenCalledWith(
        'staff.changed',
        expect.objectContaining({
          action: 'STAFF_DAY3ATI_SYNCED',
          staffId: 'user-1',
          actorId: 'admin-1',
          day3ati: { outcome: 'failed', code: 'integration.role_not_allowed' },
        }),
      );
    });

    it('removes an account that should have none any more', async () => {
      const { service, integration } = setup(staffRow({ role: 'COLLECTOR', handlesComplaints: false }));
      await expect(service.bringInStep('albazourieh', 'user-1', actor)).resolves.toEqual({
        outcome: 'removed',
        code: null,
      });
      expect(integration.removeStaff).toHaveBeenCalledWith('albazourieh', 'user-1');
    });

    it('asks again about a municipality Day3ati could not place before', async () => {
      const upsertStaff = jest
        .fn()
        .mockRejectedValueOnce(new Day3atiApiError('integration.tenant_not_mapped', 'no', 404))
        .mockResolvedValue({ userId: null });
      const { service } = setup(staffRow(), { upsertStaff });
      await service.sync(event());
      await expect(service.bringInStep('albazourieh', 'user-1', actor)).resolves.toEqual({
        outcome: 'upserted',
        code: null,
      });
    });

    it('refuses a citizen, a missing and a deleted account, sending nothing', async () => {
      for (const row of [staffRow({ kind: 'CITIZEN' }), null]) {
        const { service, integration } = setup(row);
        await expect(service.bringInStep('albazourieh', 'user-1', actor)).rejects.toMatchObject({
          code: 'STAFF_NOT_FOUND',
        });
        expect(integration.upsertStaff).not.toHaveBeenCalled();
      }
      const hidden = setup(staffRow());
      hidden.users.isStaffHidden.mockResolvedValue(true);
      await expect(hidden.service.bringInStep('albazourieh', 'user-1', actor)).rejects.toMatchObject({
        code: 'STAFF_NOT_FOUND',
      });
    });

    it('does nothing while Day3ati is not configured', async () => {
      const { service, integration } = setup(staffRow(), { isConfigured: false });
      await expect(service.bringInStep('albazourieh', 'user-1', actor)).resolves.toEqual({
        outcome: 'skipped',
        code: null,
      });
      expect(integration.upsertStaff).not.toHaveBeenCalled();
    });
  });
});
