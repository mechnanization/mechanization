import { describe, expect, it } from 'vitest';
import type {
  ComplaintCategoryView,
  ComplaintPhotoView,
  ComplaintReportListItem,
  ComplaintStage,
  ComplaintStatusView,
  ComplaintsAvailability,
} from '@mechanization/shared-schemas';
import { ApiRequestError } from './api-client';
import {
  COMPLAINT_LINK_KEPT_MS,
  anyPhotoProcessing,
  categoryOrderAfterMove,
  complaintFieldErrors,
  complaintQueueFilters,
  complaintTabCount,
  complaintsGate,
  complaintsRowsShown,
  durationOfHours,
  heldLink,
  mayAddResolutionPhoto,
  readComplaintPages,
  statsPeriodOf,
  statsPeriodProblem,
  statusOrderAfterMove,
  statusesOfTab,
  type ComplaintFieldWording,
  type ComplaintQueueValues,
} from './complaints';

const available: ComplaintsAvailability = { enabled: true, reason: null, officer: true, provisioned: true };

describe('who is offered «الشكاوى»', () => {
  it('shows the row only to an officer Day3ati accepted, where the municipality has Complaints', () => {
    expect(complaintsRowsShown(available)).toBe(true);
    expect(complaintsRowsShown({ ...available, enabled: false })).toBe(false);
    expect(complaintsRowsShown({ ...available, officer: false })).toBe(false);
    expect(complaintsRowsShown({ ...available, provisioned: false })).toBe(false);
    // Not asked yet, still loading, or the read failed: no answer is not a yes.
    expect(complaintsRowsShown(undefined)).toBe(false);
  });

  it('tells a page why it cannot be used, the municipality first', () => {
    expect(complaintsGate(available)).toBe('ready');
    expect(complaintsGate({ enabled: false, reason: 'MODULE_OFF', officer: false, provisioned: false })).toBe('off');
    expect(complaintsGate({ ...available, officer: false, provisioned: false })).toBe('notOfficer');
    expect(complaintsGate({ ...available, provisioned: false })).toBe('notReady');
  });
});

const values: ComplaintQueueValues = { tab: 'new', status: '', category: '', team: '', assignee: '', priority: '' };

describe('the queue’s filters', () => {
  it('asks for a tab’s stage', () => {
    expect(complaintQueueFilters(values, '')).toEqual({
      stage: 'new',
      overdue: undefined,
      statusId: undefined,
      categoryId: undefined,
      teamId: undefined,
      assigneeId: undefined,
      priority: undefined,
      q: undefined,
    });
  });

  it('asks for the overdue reports of every stage under «المتأخرة», and for everything under «الكل»', () => {
    expect(complaintQueueFilters({ ...values, tab: 'overdue' }, '')).toMatchObject({ stage: undefined, overdue: true });
    expect(complaintQueueFilters({ ...values, tab: 'all' }, '')).toMatchObject({ stage: undefined, overdue: undefined });
  });

  it('sends every filter that is set, and the search trimmed', () => {
    const filters = complaintQueueFilters(
      { tab: 'inProgress', status: 's1', category: 'c1', team: 't1', assignee: 'u1', priority: 'urgent' },
      '  C-0042 ',
    );
    expect(filters).toEqual({
      stage: 'inProgress',
      overdue: undefined,
      statusId: 's1',
      categoryId: 'c1',
      teamId: 't1',
      assigneeId: 'u1',
      priority: 'urgent',
      q: 'C-0042',
    });
  });

  it('counts «الكل» as every stage, the overdue ones being among them', () => {
    const counts = { new: 4, inProgress: 3, resolved: 2, rejected: 1, overdue: 5 };
    expect(complaintTabCount(counts, 'all')).toBe(10);
    expect(complaintTabCount(counts, 'overdue')).toBe(5);
    expect(complaintTabCount(counts, 'new')).toBe(4);
  });
});

function status(id: string, stage: ComplaintStage, sortOrder: number, retired = false): ComplaintStatusView {
  return {
    id,
    key: id,
    name: { ar: id, en: null, fr: null },
    stage,
    tone: 'neutral',
    icon: null,
    sortOrder,
    isInitial: false,
    retiredAt: retired ? '2026-11-30T00:00:00Z' : null,
    replacedById: null,
  };
}

const statuses = [
  status('done', 'resolved', 5),
  status('sent', 'inProgress', 2),
  status('new', 'new', 1),
  status('working', 'inProgress', 3),
  status('old', 'inProgress', 4, true),
  status('no', 'rejected', 6),
];

describe('statusesOfTab', () => {
  it('offers a stage tab its own active statuses, in progress order', () => {
    expect(statusesOfTab(statuses, 'inProgress').map((item) => item.id)).toEqual(['sent', 'working']);
  });

  it('offers «الكل» and «المتأخرة» every active status, stage by stage', () => {
    const all = ['new', 'sent', 'working', 'done', 'no'];
    expect(statusesOfTab(statuses, 'all').map((item) => item.id)).toEqual(all);
    expect(statusesOfTab(statuses, 'overdue').map((item) => item.id)).toEqual(all);
  });
});

describe('statusOrderAfterMove', () => {
  it('swaps a status with its neighbour in the same stage, sending every active status once', () => {
    expect(statusOrderAfterMove(statuses, 'working', 'up')).toEqual(['new', 'working', 'sent', 'done', 'no']);
    expect(statusOrderAfterMove(statuses, 'sent', 'down')).toEqual(['new', 'working', 'sent', 'done', 'no']);
  });

  it('never moves a status out of its stage', () => {
    expect(statusOrderAfterMove(statuses, 'sent', 'up')).toBeNull();
    expect(statusOrderAfterMove(statuses, 'working', 'down')).toBeNull();
    expect(statusOrderAfterMove(statuses, 'new', 'up')).toBeNull();
    expect(statusOrderAfterMove(statuses, 'no', 'down')).toBeNull();
  });

  it('knows nothing of a retired status', () => {
    expect(statusOrderAfterMove(statuses, 'old', 'up')).toBeNull();
  });
});

function category(id: string, sortOrder: number): ComplaintCategoryView {
  return {
    id,
    key: id,
    name: { ar: id, en: null, fr: null },
    hint: null,
    icon: null,
    sortOrder,
    defaultPriority: 'normal',
    targetResolutionHours: null,
    requiresPhoto: false,
    requiresLocation: false,
    defaultTeamId: null,
    isActive: id !== 'off',
  };
}

describe('categoryOrderAfterMove', () => {
  const categories = [category('water', 2), category('roads', 1), category('off', 3)];

  it('sends every category, switched-off ones too, with the two swapped', () => {
    expect(categoryOrderAfterMove(categories, 'water', 'up')).toEqual(['water', 'roads', 'off']);
    expect(categoryOrderAfterMove(categories, 'water', 'down')).toEqual(['roads', 'off', 'water']);
  });

  it('answers null at either end', () => {
    expect(categoryOrderAfterMove(categories, 'roads', 'up')).toBeNull();
    expect(categoryOrderAfterMove(categories, 'off', 'down')).toBeNull();
    expect(categoryOrderAfterMove(categories, 'missing', 'up')).toBeNull();
  });
});

const item = (id: string, title = id) => ({ id, title }) as unknown as ComplaintReportListItem;

describe('readComplaintPages', () => {
  const pages = [
    { items: [item('a'), item('b')], nextCursor: 'two' },
    { items: [item('b', 'older copy'), item('c')], nextCursor: 'three' },
    { items: [item('d')], nextCursor: null },
  ];
  const reader = () => {
    const asked: Array<string | undefined> = [];
    let next = 0;
    return {
      asked,
      read: async (cursor: string | undefined) => {
        asked.push(cursor);
        return pages[next++]!;
      },
    };
  };

  it('asks each page with the cursor of the one before, as many pages as shown', async () => {
    const source = reader();
    const answer = await readComplaintPages(source.read, 2);
    expect(source.asked).toEqual([undefined, 'two']);
    expect(answer.nextCursor).toBe('three');
    // A report that moved down a page between the reads is listed once, as first read.
    expect(answer.items.map((row) => row.title)).toEqual(['a', 'b', 'c']);
  });

  it('stops at the last page', async () => {
    const source = reader();
    const answer = await readComplaintPages(source.read, 9);
    expect(source.asked).toEqual([undefined, 'two', 'three']);
    expect(answer.nextCursor).toBeNull();
    expect(answer.items).toHaveLength(4);
  });
});

describe('statistics', () => {
  // Midday in Beirut on 30 November 2026.
  const now = new Date('2026-11-30T10:00:00Z');

  it('covers the preset’s days, today included', () => {
    expect(statsPeriodOf('30d', { from: '', to: '' }, now)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(statsPeriodOf('365d', { from: '', to: '' }, now)).toEqual({ from: '2025-12-01', to: '2026-11-30' });
  });

  it('takes the days chosen for a custom period', () => {
    const chosen = { from: '2026-01-01', to: '2026-02-01' };
    expect(statsPeriodOf('custom', chosen, now)).toBe(chosen);
  });

  it('refuses a missing day, an end before the start and more than a year', () => {
    expect(statsPeriodProblem({ from: '', to: '2026-11-30' })).toBe('missing');
    expect(statsPeriodProblem({ from: '2026-02-30', to: '2026-11-30' })).toBe('missing');
    expect(statsPeriodProblem({ from: '2026-11-30', to: '2026-11-29' })).toBe('order');
    expect(statsPeriodProblem({ from: '2025-01-01', to: '2026-01-01' })).toBeNull();
    expect(statsPeriodProblem({ from: '2025-01-01', to: '2026-01-02' })).toBe('tooLong');
    expect(statsPeriodProblem({ from: '2026-11-30', to: '2026-11-30' })).toBeNull();
  });

  it('says an average in hours up to two days, in days beyond', () => {
    expect(durationOfHours(null)).toBeNull();
    expect(durationOfHours(3.25)).toEqual({ unit: 'hours', value: 3.3 });
    expect(durationOfHours(47.9)).toEqual({ unit: 'hours', value: 47.9 });
    expect(durationOfHours(60)).toEqual({ unit: 'days', value: 2.5 });
  });
});

describe('heldLink', () => {
  const held = { url: 'https://media.test/a?sig=1', takenAt: 1_000 };

  it('keeps the link on screen while it is young, whatever the new one says', () => {
    expect(heldLink(held, 'https://media.test/a?sig=2', 1_000 + COMPLAINT_LINK_KEPT_MS - 1)).toBe(held);
  });

  it('takes the newest once the held one is old', () => {
    const later = 1_000 + COMPLAINT_LINK_KEPT_MS;
    expect(heldLink(held, 'https://media.test/a?sig=2', later)).toEqual({
      url: 'https://media.test/a?sig=2',
      takenAt: later,
    });
    expect(heldLink(held, held.url, later)).toBe(held);
  });

  it('shows nothing when there is no link', () => {
    expect(heldLink(held, null, 2_000)).toBeNull();
    expect(heldLink(null, null, 2_000)).toBeNull();
  });
});

const photo = (status: ComplaintPhotoView['status']) => ({ status }) as ComplaintPhotoView;

describe('a report’s photos', () => {
  it('knows when one is still being prepared, the resident’s or an «after» one', () => {
    expect(anyPhotoProcessing({ photo: photo('processing'), resolutionPhotos: [] })).toBe(true);
    expect(anyPhotoProcessing({ photo: null, resolutionPhotos: [photo('ready'), photo('processing')] })).toBe(true);
    expect(anyPhotoProcessing({ photo: photo('failed'), resolutionPhotos: [photo('ready')] })).toBe(false);
  });

  it('takes five «after» photos, a failed one not counted', () => {
    const four = [photo('ready'), photo('ready'), photo('processing'), photo('ready')];
    expect(mayAddResolutionPhoto({ resolutionPhotos: [...four, photo('failed')] })).toBe(true);
    expect(mayAddResolutionPhoto({ resolutionPhotos: [...four, photo('ready')] })).toBe(false);
  });
});

const wording = {
  'complaints.category_key_taken': 'Key already used',
  'complaints.invalid_period': 'Period not valid',
} as unknown as ComplaintFieldWording;

describe('complaintFieldErrors', () => {
  const refusal = (details: unknown) =>
    new ApiRequestError(422, {
      code: 'COMPLAINTS_INVALID_INPUT',
      kind: 'VALIDATION_FAILED',
      message: 'Day3ati refused a field',
      details: details as never,
    });

  it('words a refusal Day3ati named by code, under its field', () => {
    const error = refusal([{ path: 'key', message: 'In use', code: 'complaints.category_key_taken' }]);
    expect(complaintFieldErrors(error, wording)).toEqual({ key: 'Key already used' });
  });

  it("shows Day3ati's own sentence for a field it did not name by code", () => {
    const error = refusal([{ path: 'targetResolutionHours', message: 'Must be at least 1' }]);
    expect(complaintFieldErrors(error, wording)).toEqual({ targetResolutionHours: 'Must be at least 1' });
  });

  it('gives nothing for a refusal with no field, or one that is not the API’s', () => {
    expect(complaintFieldErrors(refusal(undefined), wording)).toEqual({});
    expect(complaintFieldErrors(new Error('boom'), wording)).toEqual({});
  });
});
