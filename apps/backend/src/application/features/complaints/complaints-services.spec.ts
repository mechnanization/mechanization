import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Day3atiComplaints } from '../../../domain/interfaces/day3ati-complaints.interface';
import type { Day3atiVillages } from '../../../domain/interfaces/day3ati-news.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { ComplaintsAvailabilityService } from './complaints-availability.service';
import type { ComplaintsActor } from './complaints-changes';
import { ComplaintsOfficersService } from './complaints-officers.service';
import { ComplaintsReportsService } from './complaints-reports.service';
import { ComplaintsSetupService } from './complaints-setup.service';

const who: ComplaintsActor = { tenantSlug: 'albazourieh', id: 'officer-1', role: 'COLLECTOR' };
const name = { ar: 'مياه', en: null, fr: null };
const status = { id: 's-1', key: 'submitted', name, stage: 'inProgress', tone: 'info', icon: null };
const report = {
  id: 'r-1',
  reference: 'C-0004',
  title: 'Leak',
  description: null,
  status,
  category: { id: 'c-1', key: 'water', name, icon: null },
  priority: 'high',
  source: 'app',
  team: null,
  assignee: null,
  reporter: { id: 'u-9', name: 'Rima Haddad' },
  location: null,
  photo: null,
  resolutionPhotos: [],
  timeline: [],
  mergedInto: null,
  dueAt: null,
  isOverdue: false,
  submittedAt: '2026-11-30T08:00:00Z',
  firstResponseAt: null,
  resolvedAt: null,
  closedAt: null,
  rating: null,
  ratingComment: null,
};
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);

const port = (answer: unknown) =>
  ({
    isConfigured: true,
    request: jest.fn().mockResolvedValue(answer),
    allPages: jest.fn(),
    fileUrl: jest.fn((value: unknown) => (typeof value === 'string' ? `https://files.example.test${value}` : null)),
  }) as unknown as jest.Mocked<Day3atiComplaints>;
const events = () => ({ emit: jest.fn() }) as unknown as jest.Mocked<EventEmitter2>;
const audited = (emitter: jest.Mocked<EventEmitter2>) => emitter.emit.mock.calls.map(([, payload]) => payload);

describe('ComplaintsReportsService', () => {
  const setup = (answer: unknown = report) => {
    const complaints = port(answer);
    const emitter = events();
    return { complaints, emitter, service: new ComplaintsReportsService(complaints, emitter) };
  };

  it('asks for a page of the queue with its filters, as the officer', async () => {
    const { service, complaints } = setup({ items: [], nextCursor: null });
    await service.list({ stage: 'new', overdue: true, q: 'C-0004', limit: 20 }, who, 'en');
    expect(complaints.request).toHaveBeenCalledWith({
      tenantSlug: 'albazourieh',
      userId: 'officer-1',
      language: 'en',
      method: 'GET',
      path: '/api/v1/complaints/manage/reports',
      query: { stage: 'new', overdue: true, q: 'C-0004', limit: 20 },
    });
  });

  it('makes a photo link of Day3ati loadable', async () => {
    const { service } = setup({
      ...report,
      photo: { id: 'p-1', status: 'ready', url: '/api/v1/files/private/x', thumbnailUrl: null, width: 1, height: 1, failureCode: null },
    });
    await expect(service.get('r-1', who, 'ar')).resolves.toMatchObject({
      photo: { url: 'https://files.example.test/api/v1/files/private/x', thumbnailUrl: null },
    });
  });

  it.each([
    ['changeStatus', { statusId: 's-1', publicReply: 'We fixed it' }, 'PUT', '/status', 'COMPLAINT_STATUS_CHANGED', { statusId: 's-1', stage: 'inProgress', replied: true }],
    ['assign', { teamId: 't-1', userId: null }, 'PUT', '/assignment', 'COMPLAINT_ASSIGNED', { teamId: 't-1', day3atiUserId: null }],
    ['edit', { title: 'Secret title', categoryId: 'c-1', priority: 'low' }, 'PUT', '', 'COMPLAINT_EDITED', { categoryId: 'c-1', priority: 'low' }],
    ['reply', { body: 'Private words', isPublic: false }, 'POST', '/replies', 'COMPLAINT_REPLIED', { isPublic: false }],
    ['merge', { intoId: 'r-2' }, 'POST', '/merge', 'COMPLAINT_MERGED', { intoId: 'r-2' }],
  ] as const)('%s sends Day3ati the act and files who did it, never its words', async (act, input, method, suffix, action, after) => {
    const { service, complaints, emitter } = setup();
    await (service[act] as (id: string, input: unknown, actor: ComplaintsActor, lang: 'ar') => Promise<unknown>)('r-1', input, who, 'ar');

    expect(complaints.request).toHaveBeenCalledWith(
      expect.objectContaining({ method, path: `/api/v1/complaints/manage/reports/r-1${suffix}`, body: input }),
    );
    expect(audited(emitter)).toEqual([
      { tenantSlug: 'albazourieh', action, entityType: 'ComplaintReport', entityId: 'r-1', after, actorId: 'officer-1', actorRole: 'COLLECTOR' },
    ]);
    expect(JSON.stringify(audited(emitter))).not.toMatch(/Secret title|Private words|We fixed it|Rima/);
  });

  it('files nothing for an act Day3ati refuses', async () => {
    const { service, complaints, emitter } = setup();
    complaints.request.mockRejectedValue(new Error('refused'));
    await expect(service.merge('r-1', { intoId: 'r-2' }, who, 'ar')).rejects.toThrow('refused');
    expect(emitter.emit).not.toHaveBeenCalled();
  });

  it('answers an unreadable report as unavailable, never half of it', async () => {
    const { service } = setup({ ...report, status: { id: 's-1' } });
    await expect(service.get('r-1', who, 'ar')).rejects.toMatchObject({ code: 'COMPLAINTS_UNAVAILABLE' });
  });

  it('sends a photo read from its bytes under a name of ours', async () => {
    const { service, complaints, emitter } = setup();
    await service.addPhoto('r-1', jpeg, who, 'ar');

    const call = complaints.request.mock.calls[0]![0];
    expect(call).toMatchObject({ method: 'POST', path: '/api/v1/complaints/manage/reports/r-1/photos', timeoutMs: 90_000 });
    const sent = (call.form as FormData).get('Photo') as File;
    expect(sent.name).toBe('photo.jpg');
    expect(sent.type).toBe('image/jpeg');
    expect(audited(emitter)[0]).toMatchObject({ action: 'COMPLAINT_PHOTO_ADDED', after: { photos: 0 } });
  });

  it.each([
    ['no file', undefined, 'complaints.unsupported_photo'],
    ['a PDF', Buffer.from('%PDF-1.7\n%âãÏÓ\n'), 'complaints.unsupported_photo'],
    ['text renamed to a photo', Buffer.from('hello, I am a photo'), 'complaints.unsupported_photo'],
    ['a photo over 10 MB', Buffer.concat([jpeg, Buffer.alloc(10 * 1024 * 1024)]), 'complaints.photo_too_large'],
  ])('refuses %s before anything travels', async (_label, file, code) => {
    const { service, complaints } = setup();
    await expect(service.addPhoto('r-1', file, who, 'ar')).rejects.toMatchObject({
      code: 'COMPLAINTS_INVALID_INPUT',
      details: [expect.objectContaining({ path: 'photo', code })],
    });
    expect(complaints.request).not.toHaveBeenCalled();
  });
});

describe('ComplaintsSetupService', () => {
  const category = {
    id: 'c-1',
    key: 'water',
    name,
    hint: null,
    icon: null,
    sortOrder: 1,
    defaultPriority: 'normal',
    targetResolutionHours: null,
    requiresPhoto: true,
    requiresLocation: true,
    defaultTeamId: null,
    isActive: false,
  };
  const setup = (answer: unknown) => {
    const complaints = port(answer);
    const emitter = events();
    return { complaints, emitter, service: new ComplaintsSetupService(complaints, emitter) };
  };

  it('sends a category edit whole, the key as null because it never changes', async () => {
    const { service, complaints, emitter } = setup(category);
    const input = {
      nameAr: 'مياه',
      nameEn: null,
      nameFr: null,
      hintAr: null,
      hintEn: null,
      hintFr: null,
      icon: null,
      defaultPriority: 'normal' as const,
      targetResolutionHours: null,
      requiresPhoto: true,
      requiresLocation: true,
      defaultTeamId: null,
      isActive: false,
    };
    await service.updateCategory('c-1', input, who, 'ar');
    expect(complaints.request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'PUT', path: '/api/v1/complaints/manage/categories/c-1', body: { ...input, key: null } }),
    );
    expect(audited(emitter)[0]).toMatchObject({
      action: 'COMPLAINT_CATEGORY_UPDATED',
      entityType: 'ComplaintCategory',
      after: { key: 'water', isActive: false },
    });
  });

  it('removes a status with the replacement as a query, and files it', async () => {
    const { service, complaints, emitter } = setup(undefined);
    await service.removeStatus('s-1', 's-2', who, 'ar');
    expect(complaints.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'DELETE',
        path: '/api/v1/complaints/manage/statuses/s-1',
        query: { replacementId: 's-2' },
      }),
    );
    expect(audited(emitter)[0]).toMatchObject({ action: 'COMPLAINT_STATUS_REMOVED', after: { replacementId: 's-2' } });
  });

  it('names a team member by their Day3ati id', async () => {
    const { service, complaints } = setup({ id: 't-1', name, isActive: true, members: [] });
    await service.addMember('t-1', 'd3-user', who, 'ar');
    expect(complaints.request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'PUT', path: '/api/v1/complaints/manage/teams/t-1/members/d3-user' }),
    );
  });

  it('answers an unreadable list as unavailable', async () => {
    const { service } = setup([category, { id: 'c-2' }]);
    await expect(service.listCategories(who, 'ar')).rejects.toMatchObject({ code: 'COMPLAINTS_UNAVAILABLE' });
  });
});

describe('ComplaintsOfficersService', () => {
  const officer = (over: Record<string, unknown> = {}) => ({
    kind: 'STAFF',
    role: 'COLLECTOR',
    isActive: true,
    day3atiRole: 'complaints_officer',
    day3atiPermissions: ['complaints.manage', 'complaints.view'],
    day3atiUserId: 'd3-user',
    ...over,
  });
  const of = (row: unknown) =>
    new ComplaintsOfficersService({ findById: jest.fn().mockResolvedValue(row) } as unknown as UserRepository);

  it('admits an account whose Day3ati role manages complaints, once Day3ati accepted it', async () => {
    await expect(of(officer()).assertOfficer('u')).resolves.toBeUndefined();
  });

  it.each([
    ['no account', null],
    ['a citizen', officer({ kind: 'CITIZEN' })],
    ['a disabled account', officer({ isActive: false })],
    ['a role that does not manage complaints', officer({ day3atiRole: 'news_editor', day3atiPermissions: ['news.write'] })],
    ['a role that only views them', officer({ day3atiPermissions: ['complaints.view'] })],
    ['«مشاهد فقط», whatever is stored', officer({ role: 'VIEWER' })],
  ])('refuses %s as not an officer', async (_label, row) => {
    await expect(of(row).assertOfficer('u')).rejects.toMatchObject({ code: 'COMPLAINTS_NOT_AN_OFFICER' });
  });

  it('refuses an account Day3ati has not accepted yet', async () => {
    await expect(of(officer({ day3atiUserId: undefined })).assertOfficer('u')).rejects.toMatchObject({
      code: 'COMPLAINTS_ACCOUNT_NOT_READY',
    });
  });

  it('lists the accounts whose Day3ati role manages complaints, never «مشاهد فقط»', async () => {
    const manages = ['complaints.manage'];
    const service = new ComplaintsOfficersService({
      listComplaintOfficers: jest.fn().mockResolvedValue([
        { id: 'a', fullName: 'A', role: 'COLLECTOR', isActive: true, day3atiUserId: null, day3atiPermissions: manages },
        { id: 'b', fullName: 'B', role: 'VIEWER', isActive: true, day3atiUserId: null, day3atiPermissions: manages },
      ]),
    } as unknown as UserRepository);
    await expect(service.list()).resolves.toEqual([
      { staffId: 'a', fullName: 'A', role: 'COLLECTOR', isActive: true, day3atiUserId: null },
    ]);
  });
});

describe('ComplaintsAvailabilityService', () => {
  const setup = (over: { configured?: boolean; modules?: string[] | null; account?: Record<string, unknown> | null } = {}) => {
    const villages = {
      villageOf: jest
        .fn()
        .mockResolvedValue(over.modules === null ? null : { villageId: 'v', externalTenant: 't', modules: over.modules ?? ['complaints'] }),
      refresh: jest.fn(),
    } as unknown as Day3atiVillages;
    const users = {
      findById: jest.fn().mockResolvedValue(
        over.account === undefined
          ? { role: 'COLLECTOR', isActive: true, day3atiPermissions: ['complaints.manage'], day3atiUserId: 'd3' }
          : over.account,
      ),
    } as unknown as UserRepository;
    const complaints = { isConfigured: over.configured ?? true } as Day3atiComplaints;
    return new ComplaintsAvailabilityService(complaints, villages, users);
  };

  it('says the municipality’s answer and the account’s', async () => {
    await expect(setup().forStaff('albazourieh', 'u')).resolves.toEqual({
      enabled: true,
      reason: null,
      officer: true,
      provisioned: true,
    });
    await expect(
      setup({ modules: ['news'], account: { role: 'COLLECTOR' } }).forStaff('albazourieh', 'u'),
    ).resolves.toEqual({ enabled: false, reason: 'MODULE_OFF', officer: false, provisioned: false });
  });

  it('says why it is off', async () => {
    await expect(setup({ configured: false }).forStaff('t', 'u')).resolves.toMatchObject({ reason: 'NOT_CONFIGURED' });
    await expect(setup({ modules: null }).forStaff('t', 'u')).resolves.toMatchObject({ reason: 'NOT_LINKED' });
  });

  it('is never provisioned without a role that manages complaints, whatever id is left on the row', async () => {
    await expect(
      setup({
        account: { role: 'COLLECTOR', isActive: true, day3atiPermissions: ['news.write'], day3atiUserId: 'd3' },
      }).forStaff('t', 'u'),
    ).resolves.toMatchObject({ officer: false, provisioned: false });
  });
});
