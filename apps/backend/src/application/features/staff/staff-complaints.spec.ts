import { StaffService } from './staff.service';

/** «يعالج الشكاوى» on a staff account (0123): which roles may carry it, and what a change records. */
describe('StaffService and the complaints switch', () => {
  const target = (over: Record<string, unknown> = {}) => ({
    kind: 'STAFF',
    role: 'COLLECTOR',
    handlesComplaints: false,
    ...over,
  });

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
    );
    return { service, users, events, revocation };
  };
  const actor = { id: 'admin-1', role: 'SUPER_ADMIN' as const };
  const base = { tenantSlug: 'albazourieh', id: 'staff-1', actor };
  const emitted = (events: { emit: jest.Mock }) => events.emit.mock.calls.map(([, payload]) => payload);

  it('switches an account on, records it, and revokes no session', async () => {
    const { service, users, events, revocation } = setup();
    await service.update({ ...base, handlesComplaints: true });
    expect(users.updateStaff).toHaveBeenCalledWith('staff-1', expect.objectContaining({ handlesComplaints: true }));
    expect(revocation.forget).not.toHaveBeenCalled();
    expect(emitted(events)).toEqual([
      expect.objectContaining({ action: 'STAFF_UPDATED', changed: ['handlesComplaints'], handlesComplaints: true }),
    ]);
  });

  it('writes and records no switch that did not move', async () => {
    const { service, users, events } = setup(target({ handlesComplaints: true }));
    await service.update({ ...base, firstName: 'Rima', handlesComplaints: true });
    expect(users.updateStaff.mock.calls[0][1]).not.toHaveProperty('handlesComplaints');
    expect(emitted(events)[0]).toMatchObject({ changed: ['firstName'] });
    expect(emitted(events)[0]).not.toHaveProperty('handlesComplaints');
  });

  it.each([
    ['switching «مشاهد فقط» on', target({ role: 'VIEWER' }), { handlesComplaints: true }],
    ['making a switched-on account «مشاهد فقط»', target({ handlesComplaints: true }), { role: 'VIEWER' as const }],
  ])('refuses %s, writing nothing', async (_label, row, change) => {
    const { service, users } = setup(row);
    await expect(service.update({ ...base, ...change })).rejects.toMatchObject({
      code: 'STAFF_COMPLAINTS_ROLE_NOT_ELIGIBLE',
    });
    expect(users.updateStaff).not.toHaveBeenCalled();
  });

  it('lets a switched-on account become «مشاهد فقط» when the switch goes off with it', async () => {
    const { service, users } = setup(target({ handlesComplaints: true }));
    await service.update({ ...base, role: 'VIEWER', handlesComplaints: false });
    expect(users.updateStaff).toHaveBeenCalledWith(
      'staff-1',
      expect.objectContaining({ role: 'VIEWER', handlesComplaints: false }),
    );
  });

  it('creates an account switched on, and refuses it on «مشاهد فقط» before anything is written', async () => {
    const { service, users, events } = setup();
    const input = { tenantSlug: 't', email: 'a@b.test', password: 'x'.repeat(12), firstName: 'A', lastName: 'B', actor };
    await service.create({ ...input, role: 'COLLECTOR', handlesComplaints: true });
    expect(users.createStaff).toHaveBeenCalledWith(expect.objectContaining({ handlesComplaints: true }));
    expect(emitted(events)[0]).toMatchObject({ action: 'STAFF_CREATED', handlesComplaints: true });

    users.createStaff.mockClear();
    await expect(service.create({ ...input, role: 'VIEWER', handlesComplaints: true })).rejects.toMatchObject({
      code: 'STAFF_COMPLAINTS_ROLE_NOT_ELIGIBLE',
    });
    expect(users.createStaff).not.toHaveBeenCalled();
  });
});
