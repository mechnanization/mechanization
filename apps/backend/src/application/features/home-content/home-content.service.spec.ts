import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Day3atiHomeContent } from '../../../domain/interfaces/day3ati-home-content.interface';
import { ConflictError } from '../../../domain/errors/domain-error';
import { HOME_NOTICES, HOME_POLLS, USEFUL_NUMBERS } from './home-content.resources';
import { HomeContentService, type HomeContentActor } from './home-content.service';

const who = { tenantSlug: 'albazourieh', id: 'staff-1', role: 'SUPER_ADMIN', language: 'ar' } as HomeContentActor;
const session = { tenantSlug: 'albazourieh', userId: 'staff-1', language: 'ar' };
const ID = '3f2a9c1e-0b7d-4e55-9a31-5d6f7a8b9c0d';
const text = (ar: string) => ({ ar, en: null, fr: null });

const notice = {
  id: ID,
  kind: 'water',
  title: text('انقطاع المياه'),
  detail: null,
  startsAt: '2026-12-21T06:00:00+00:00',
  endsAt: '2026-12-21T12:00:00+00:00',
  isShownNow: true,
};
const number = { id: ID, label: text('الدفاع المدني'), number: '125', sortOrder: '3', isActive: true };
/** Answers out of order, and the int32s as digit strings: its schema allows both. */
const poll = {
  id: ID,
  question: text('هل نضيف إنارة؟'),
  endsAt: '2030-01-01T10:00:00+00:00',
  isOpen: true,
  totalVotes: '1',
  options: [
    { id: 'b', label: text('لا'), sortOrder: 1, votes: 0 },
    { id: 'a', label: text('نعم'), sortOrder: 0, votes: '1' },
  ],
};

const setup = (...answers: unknown[]) => {
  const request = jest.fn();
  for (const answer of answers) request.mockResolvedValueOnce(answer);
  const emit = jest.fn();
  const service = new HomeContentService(
    { isConfigured: true, request } as unknown as Day3atiHomeContent,
    { emit } as unknown as EventEmitter2,
  );
  return { service, request, emit };
};

describe('HomeContentService', () => {
  it('lists as the signed-in user, in the page’s language', async () => {
    const { service, request } = setup([notice]);
    await expect(service.list(HOME_NOTICES, who)).resolves.toEqual([notice]);
    expect(request).toHaveBeenCalledWith({ ...session, method: 'GET', path: '/api/v1/community/manage/notices' });
  });

  it('reads a poll’s answers in display order, and digit strings as numbers', async () => {
    const { service } = setup([poll]);
    const [read] = await service.list(HOME_POLLS, who);
    expect(read).toMatchObject({ totalVotes: 1, options: [{ id: 'a', votes: 1 }, { id: 'b', votes: 0 }] });
  });

  it.each([
    [HOME_NOTICES, { ...notice, kind: 'fire' }],
    [HOME_NOTICES, { ...notice, endsAt: 'tomorrow' }],
    [USEFUL_NUMBERS, { ...number, label: { en: 'no Arabic' } }],
    [HOME_POLLS, { ...poll, options: [{ id: 'a' }] }],
  ])('is unavailable, never a half list, when an item is not what the contract says', async (resource, broken) => {
    const { service } = setup([broken]);
    await expect(service.list(resource as typeof HOME_NOTICES, who)).rejects.toMatchObject({
      code: 'HOME_CONTENT_UNAVAILABLE',
    });
  });

  it('adds an item and leaves an audit event with no text and no phone number in it', async () => {
    const { service, request, emit } = setup(number);
    const input = { label: text('الدفاع المدني'), number: '125', sortOrder: 3, isActive: true };
    await service.create(USEFUL_NUMBERS, input, who);
    expect(request).toHaveBeenCalledWith({
      ...session,
      method: 'POST',
      path: '/api/v1/community/manage/useful-numbers',
      body: input,
    });
    expect(emit).toHaveBeenCalledWith('home-content.changed', {
      tenantSlug: 'albazourieh',
      action: 'USEFUL_NUMBER_CREATED',
      entityType: 'UsefulNumber',
      entityId: ID,
      after: { sortOrder: 3, isActive: true },
      actorId: 'staff-1',
      actorRole: 'SUPER_ADMIN',
    });
  });

  it('deletes an item, whose answer is empty, and files it', async () => {
    const { service, request, emit } = setup(undefined);
    await service.remove(HOME_NOTICES, ID, who);
    expect(request).toHaveBeenCalledWith({
      ...session,
      method: 'DELETE',
      path: `/api/v1/community/manage/notices/${ID}`,
    });
    expect(emit).toHaveBeenCalledWith('home-content.changed', expect.objectContaining({ action: 'HOME_NOTICE_DELETED' }));
  });

  it('files nothing when Day3ati refuses', async () => {
    const { service, request, emit } = setup();
    request.mockRejectedValue(new ConflictError({ code: 'HOME_CONTENT_POLL_HAS_VOTES', message: 'x' }));
    await expect(
      service.update(HOME_POLLS, ID, { question: text('س'), endsAt: poll.endsAt, options: [] }, who),
    ).rejects.toMatchObject({ code: 'HOME_CONTENT_POLL_HAS_VOTES' });
    expect(emit).not.toHaveBeenCalled();
  });

  describe('closing a poll early', () => {
    it('sends the question and answers on file, with the end set to now', async () => {
      const { service, request, emit } = setup([poll], { ...poll, isOpen: false });
      const before = Date.now();
      await expect(service.closePoll(ID, who)).resolves.toMatchObject({ isOpen: false });

      const sent = request.mock.calls[1][0];
      expect(sent).toMatchObject({
        method: 'PUT',
        path: `/api/v1/community/manage/polls/${ID}`,
        body: { question: poll.question, options: [text('نعم'), text('لا')] },
      });
      expect(Date.parse(sent.body.endsAt)).toBeGreaterThanOrEqual(before);
      expect(Date.parse(sent.body.endsAt)).toBeLessThanOrEqual(Date.now());
      expect(emit).toHaveBeenCalledWith('home-content.changed', expect.objectContaining({ action: 'HOME_POLL_CLOSED' }));
    });

    it('leaves a poll that is already closed as it is', async () => {
      const { service, request, emit } = setup([{ ...poll, isOpen: false }]);
      await service.closePoll(ID, who);
      expect(request).toHaveBeenCalledTimes(1);
      expect(emit).not.toHaveBeenCalled();
    });

    it('waits for an edit of ours to the same poll, so the copy it sends back is the edited one', async () => {
      const { service, request } = setup();
      let finishEdit!: (body: unknown) => void;
      const edited = { ...poll, question: text('سؤال معدل') };
      request
        .mockImplementationOnce(() => new Promise((resolve) => (finishEdit = resolve)))
        .mockResolvedValueOnce([edited])
        .mockResolvedValueOnce({ ...edited, isOpen: false });
      const edit = service.update(HOME_POLLS, ID, { question: edited.question, endsAt: poll.endsAt, options: [] }, who);
      const close = service.closePoll(ID, who);
      await new Promise((resolve) => setImmediate(resolve));
      expect(request).toHaveBeenCalledTimes(1);

      finishEdit(edited);
      await Promise.all([edit, close]);
      expect(request.mock.calls[2][0].body.question).toEqual(text('سؤال معدل'));
    });

    it('says a poll that is gone was not found', async () => {
      const { service } = setup([]);
      await expect(service.closePoll(ID, who)).rejects.toMatchObject({ code: 'HOME_CONTENT_NOT_FOUND' });
    });
  });
});
