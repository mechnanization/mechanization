import { StaffService } from './staff.service';

const NEWS = ['dashboard.access', 'news.publish', 'news.write'];
const COMPLAINTS = ['complaints.manage', 'complaints.view', 'dashboard.access'];

/**
 * The Day3ati role chosen in the staff form (0124, decision of 2026-12-02): which
 * staff roles may hold one, that a key is checked against Day3ati's own list before
 * anything is written, and what a change records.
 */
describe('StaffService and the Day3ati role', () => {
  const target = (over: Record<string, unknown> = {}) => ({
    kind: 'STAFF',
    role: 'COLLECTOR',
    day3atiRole: null,
    day3atiPermissions: [],
    ...over,
  });

  /** Day3ati's list for the municipality, as `Day3atiRolesService.resolve` reads it. */
  const offered: Record<string, string[]> = { news_editor: NEWS, complaints_officer: COMPLAINTS };

  const setup = (row: unknown = target()) => {
    const users = {
      findById: jest.fn().mockResolvedValue(row),
      isStaffHidden: jest.fn().mockResolvedValue(false),
      createStaff: jest.fn().mockResolvedValue('new-id'),
      updateStaff: jest.fn().mockResolvedValue(undefined),
    };
    const events = { emit: jest.fn() };
    const hasher = { hash: jest.fn().mockResolvedValue('hash') };
    const revocation = { forget: jest.fn() };
    const roles = {
      resolve: jest.fn(async (_tenant: string, key: string) => {
        if (!offered[key]) throw Object.assign(new Error('not offered'), { code: 'STAFF_DAY3ATI_ROLE_NOT_OFFERED' });
        return { key, name: { ar: key, en: null, fr: null }, description: null, permissions: offered[key] };
      }),
    };
    const service = new StaffService(
      users as never,
      hasher as never,
      {} as never,
      {} as never,
      revocation as never,
      {} as never,
      events as never,
      {} as never,
      {} as never,
      {} as never,
      roles as never,
    );
    return { service, users, events, revocation, roles };
  };
  const actor = { id: 'admin-1', role: 'SUPER_ADMIN' as const };
  const base = { tenantSlug: 'albazourieh', id: 'staff-1', actor };
  const emitted = (events: { emit: jest.Mock }) => events.emit.mock.calls.map(([, payload]) => payload);
  const newAccount = {
    tenantSlug: 'albazourieh',
    email: 'a@b.test',
    password: 'x'.repeat(12),
    firstName: 'A',
    lastName: 'B',
    actor,
  };

  it('creates an account with the chosen role and the permissions Day3ati lists for it, and records the key', async () => {
    const { service, users, events, roles } = setup();
    await service.create({ ...newAccount, role: 'COLLECTOR', day3atiRole: 'complaints_officer' });
    expect(roles.resolve).toHaveBeenCalledWith('albazourieh', 'complaints_officer');
    expect(users.createStaff).toHaveBeenCalledWith(
      expect.objectContaining({ day3ati: { role: 'complaints_officer', permissions: COMPLAINTS } }),
    );
    expect(emitted(events)[0]).toMatchObject({ action: 'STAFF_CREATED', day3atiRole: 'complaints_officer' });
  });

  it('creates an account that is ours alone when no role is chosen, asking Day3ati nothing', async () => {
    for (const day3atiRole of [undefined, null]) {
      const { service, users, events, roles } = setup();
      await service.create({ ...newAccount, role: 'ADMINISTRATIVE_OFFICER', day3atiRole });
      expect(roles.resolve).not.toHaveBeenCalled();
      expect(users.createStaff).toHaveBeenCalledWith(expect.objectContaining({ day3ati: null }));
      expect(emitted(events)[0]).not.toHaveProperty('day3atiRole');
    }
  });

  it('refuses a key Day3ati does not offer, and a role on «مشاهد فقط», before anything is written', async () => {
    const offList = setup();
    await expect(offList.service.create({ ...newAccount, role: 'COLLECTOR', day3atiRole: 'mayor' })).rejects.toMatchObject({
      code: 'STAFF_DAY3ATI_ROLE_NOT_OFFERED',
    });
    expect(offList.users.createStaff).not.toHaveBeenCalled();

    const viewer = setup();
    await expect(
      viewer.service.create({ ...newAccount, role: 'VIEWER', day3atiRole: 'news_editor' }),
    ).rejects.toMatchObject({ code: 'STAFF_DAY3ATI_ROLE_NOT_ELIGIBLE' });
    expect(viewer.roles.resolve).not.toHaveBeenCalled();
    expect(viewer.users.createStaff).not.toHaveBeenCalled();
  });

  it('replaces a role, records the change by key, and revokes no session', async () => {
    const { service, users, events, revocation } = setup(target({ day3atiRole: 'news_editor', day3atiPermissions: NEWS }));
    await service.update({ ...base, day3atiRole: 'complaints_officer' });
    expect(users.updateStaff).toHaveBeenCalledWith(
      'staff-1',
      expect.objectContaining({ day3ati: { role: 'complaints_officer', permissions: COMPLAINTS } }),
    );
    expect(revocation.forget).not.toHaveBeenCalled();
    expect(emitted(events)).toEqual([
      expect.objectContaining({ action: 'STAFF_UPDATED', changed: ['day3atiRole'], day3atiRole: 'complaints_officer' }),
    ]);
  });

  it('removes the role with null, recorded as null', async () => {
    const { service, users, events, roles } = setup(target({ day3atiRole: 'news_editor', day3atiPermissions: NEWS }));
    await service.update({ ...base, day3atiRole: null });
    expect(roles.resolve).not.toHaveBeenCalled();
    expect(users.updateStaff).toHaveBeenCalledWith('staff-1', expect.objectContaining({ day3ati: null }));
    expect(emitted(events)[0]).toMatchObject({ changed: ['day3atiRole'], day3atiRole: null });
  });

  it('writes and records no role that did not move', async () => {
    const { service, users, events } = setup(target({ day3atiRole: 'news_editor', day3atiPermissions: NEWS }));
    await service.update({ ...base, firstName: 'Rima', day3atiRole: 'news_editor' });
    expect(users.updateStaff.mock.calls[0][1]).not.toHaveProperty('day3ati');
    expect(emitted(events)[0]).toMatchObject({ changed: ['firstName'] });
    expect(emitted(events)[0]).not.toHaveProperty('day3atiRole');
  });

  it('stores the permissions Day3ati lists now when the same role is sent and they moved, as no change of role', async () => {
    const { service, users, events } = setup(target({ day3atiRole: 'news_editor', day3atiPermissions: ['news.write'] }));
    await service.update({ ...base, day3atiRole: 'news_editor' });
    expect(users.updateStaff).toHaveBeenCalledWith(
      'staff-1',
      expect.objectContaining({ day3ati: { role: 'news_editor', permissions: NEWS } }),
    );
    expect(emitted(events)[0]).not.toHaveProperty('day3atiRole');
  });

  it.each([
    ['giving «مشاهد فقط» a role', target({ role: 'VIEWER' }), { day3atiRole: 'news_editor' }],
    ['making an account with a role «مشاهد فقط»', target({ day3atiRole: 'news_editor' }), { role: 'VIEWER' as const }],
  ])('refuses %s, writing nothing', async (_label, row, change) => {
    const { service, users } = setup(row);
    await expect(service.update({ ...base, ...change })).rejects.toMatchObject({
      code: 'STAFF_DAY3ATI_ROLE_NOT_ELIGIBLE',
    });
    expect(users.updateStaff).not.toHaveBeenCalled();
  });

  it('lets an account become «مشاهد فقط» when its role goes with it', async () => {
    const { service, users } = setup(target({ day3atiRole: 'news_editor', day3atiPermissions: NEWS }));
    await service.update({ ...base, role: 'VIEWER', day3atiRole: null });
    expect(users.updateStaff).toHaveBeenCalledWith('staff-1', expect.objectContaining({ role: 'VIEWER', day3ati: null }));
  });
});
