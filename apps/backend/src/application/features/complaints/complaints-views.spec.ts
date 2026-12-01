import {
  toCategoryView,
  toCounts,
  toNearbyReport,
  toReportDetail,
  toReportPage,
  toSettingsView,
  toStatsView,
  toStatusView,
  toTeamView,
} from './complaints-views';

/* Answers as Day3ati's OpenAPI describes them (2026-11-30), with a field it may add later. */
const link = (value: unknown) => (typeof value === 'string' ? `https://files.example.test${value}` : null);
const name = { ar: 'مياه', en: 'Water', fr: null };
const status = { id: 's-1', key: 'submitted', name, stage: 'new', tone: 'info', icon: null };
const category = { id: 'c-1', key: 'water', name, icon: 'droplets' };
const person = { id: 'u-1', name: 'Rima', avatarUrl: 'https://cdn.example.test/a.png' };
const photo = {
  id: 'p-1',
  status: 'ready',
  url: '/api/v1/files/private/x',
  thumbnailUrl: '/api/v1/files/private/t',
  width: '800',
  height: 600,
  blurhash: 'LKO2',
  failureCode: null,
};
const listItem = {
  id: 'r-1',
  reference: 'C-0004',
  title: 'Leak',
  status,
  category,
  priority: 'high',
  team: { id: 't-1', name },
  assignee: person,
  locationLabel: 'Main square',
  dueAt: null,
  isOverdue: false,
  thumbnailUrl: photo.thumbnailUrl,
  submittedAt: '2026-11-30T08:00:00Z',
  updatedAt: '2026-11-30T09:00:00Z',
};
const detail = {
  ...listItem,
  description: 'Water all over the road',
  source: 'app',
  reporter: person,
  location: { latitude: '33.2708', longitude: 35.2044, label: 'Main square' },
  photo,
  resolutionPhotos: [{ ...photo, id: 'p-2', status: 'processing', url: null, thumbnailUrl: null }],
  timeline: [
    {
      id: 'e-1',
      type: 'publicReply',
      body: 'On our way',
      isPublic: true,
      fromStatus: null,
      toStatus: null,
      actor: person,
      createdAt: '2026-11-30T09:00:00Z',
    },
  ],
  mergedInto: null,
  firstResponseAt: null,
  resolvedAt: null,
  closedAt: null,
  rating: null,
  ratingComment: null,
};

describe('complaints answers', () => {
  it('reads a category, with its limits as digits, and nothing it was not asked for', () => {
    const view = toCategoryView({
      id: 'c-1',
      key: 'water',
      name,
      hint: null,
      icon: 'droplets',
      sortOrder: '2',
      defaultPriority: 'normal',
      targetResolutionHours: '48',
      requiresPhoto: true,
      requiresLocation: false,
      defaultTeamId: null,
      isActive: true,
      secretLater: 'x',
    });
    expect(view).toEqual({
      id: 'c-1',
      key: 'water',
      name,
      hint: null,
      icon: 'droplets',
      sortOrder: 2,
      defaultPriority: 'normal',
      targetResolutionHours: 48,
      requiresPhoto: true,
      requiresLocation: false,
      defaultTeamId: null,
      isActive: true,
    });
  });

  it('reads a status, a retired one included', () => {
    expect(
      toStatusView({ ...status, sortOrder: 1, isInitial: false, retiredAt: '2026-11-30T09:00:00Z', replacedById: 's-2' }),
    ).toMatchObject({ retiredAt: '2026-11-30T09:00:00Z', replacedById: 's-2' });
    expect(toStatusView({ ...status, stage: 'closed', sortOrder: 1, isInitial: true, retiredAt: null })).toBeNull();
  });

  it('reads a team and its members', () => {
    const team = { id: 't-1', name, isActive: true, members: [{ userId: 'u-1', displayName: null, addedAt: '2026-11-30T09:00:00Z' }] };
    expect(toTeamView(team)).toEqual(team);
    expect(toTeamView({ ...team, members: [{ userId: 'u-1' }] })).toBeNull();
  });

  it('reads a page of reports, leaving out what no screen shows', () => {
    const page = toReportPage({ items: [listItem], nextCursor: null }, link);
    expect(page?.nextCursor).toBeNull();
    expect(page?.items[0]?.assignee).toEqual({ id: 'u-1', name: 'Rima' });
    expect(page?.items[0]?.thumbnailUrl).toBe('https://files.example.test/api/v1/files/private/t');
    expect(toReportPage({ items: [listItem], nextCursor: 'abc' }, link)?.nextCursor).toBe('abc');
    expect(toReportPage({ items: [{ ...listItem, priority: 'extreme' }] }, link)).toBeNull();
    expect(toReportPage({ items: [listItem], nextCursor: 7 }, link)).toBeNull();
  });

  it('reads the counts, and refuses a missing one', () => {
    const counts = { new: 1, inProgress: '2', resolved: 3, rejected: 0, overdue: 1 };
    expect(toCounts(counts)).toEqual({ new: 1, inProgress: 2, resolved: 3, rejected: 0, overdue: 1 });
    expect(toCounts({ ...counts, overdue: undefined })).toBeNull();
  });

  it('reads one report, its place as numbers and its photos without placeholders', () => {
    const view = toReportDetail(detail, link);
    expect(view?.location).toEqual({ latitude: 33.2708, longitude: 35.2044, label: 'Main square' });
    expect(view?.photo).toEqual({
      id: 'p-1',
      status: 'ready',
      url: 'https://files.example.test/api/v1/files/private/x',
      thumbnailUrl: 'https://files.example.test/api/v1/files/private/t',
      width: 800,
      height: 600,
      failureCode: null,
    });
    expect(view?.resolutionPhotos[0]?.status).toBe('processing');
    expect(view?.reporter).toEqual({ id: 'u-1', name: 'Rima' });
  });

  it('passes every photo link through the port, which alone decides what a screen may load', () => {
    const only = jest.fn().mockReturnValue(null);
    const view = toReportDetail(detail, only);
    expect(view?.photo).toMatchObject({ url: null, thumbnailUrl: null });
    expect(only.mock.calls.map(([value]) => value)).toEqual([
      photo.url,
      photo.thumbnailUrl,
      null,
      null,
    ]);
  });

  it.each([
    ['a place off the globe', { location: { latitude: 91, longitude: 0 } }],
    ['no reporter', { reporter: null }],
    ['a timeline line of an unknown kind', { timeline: [{ ...detail.timeline[0], type: 'shouted' }] }],
    ['a half-read photo list', { resolutionPhotos: [{ id: 'p' }] }],
    ['a team it cannot read', { team: { id: 't-1' } }],
    ['a date that is no date', { resolvedAt: 'soon' }],
  ])('refuses a report with %s', (_label, change) => {
    expect(toReportDetail({ ...detail, ...change }, link)).toBeNull();
  });

  it('reads the nearby reports, the settings and the statistics', () => {
    expect(
      toNearbyReport({ id: 'r-2', reference: 'C-0005', title: 'Leak', status, distanceMeters: '12.5', submittedAt: detail.submittedAt }),
    ).toMatchObject({ distanceMeters: 12.5 });
    expect(
      toSettingsView({ freeReportsPerDay: null, extraReportPrice: '1.50', currency: 'USD', paymentsAvailable: false }),
    ).toEqual({ freeReportsPerDay: null, extraReportPrice: 1.5, currency: 'USD', paymentsAvailable: false });
    const stats = {
      from: '2026-10-31T00:00:00Z',
      to: '2026-11-30T00:00:00Z',
      openNew: 1,
      openInProgress: 2,
      overdue: 0,
      submitted: 5,
      resolved: 3,
      rejected: 1,
      averageFirstResponseHours: null,
      averageResolutionHours: 30.5,
      averageRating: '4.5',
      ratings: 2,
      byCategory: [{ categoryId: 'c-1', key: 'water', name, submitted: 5, resolved: 3, openNow: 2 }],
    };
    expect(toStatsView(stats)).toMatchObject({ averageResolutionHours: 30.5, averageRating: 4.5 });
    expect(toStatsView({ ...stats, byCategory: [{}] })).toBeNull();
  });
});
