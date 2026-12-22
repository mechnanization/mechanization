import type { Day3atiHomeContent } from '../../../domain/interfaces/day3ati-home-content.interface';
import type { Day3atiVillages } from '../../../domain/interfaces/day3ati-news.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { HomeContentAvailabilityService } from './home-content-availability.service';

const editor = { kind: 'STAFF', isActive: true, role: 'SUPER_ADMIN', day3atiPermissions: ['community.manage'] };

const make = ({ user = editor as object | null, isConfigured = true, villageOf = async (): Promise<unknown> => ({}) } = {}) =>
  new HomeContentAvailabilityService(
    { isConfigured } as Day3atiHomeContent,
    { villageOf } as unknown as Day3atiVillages,
    { findById: async () => user } as unknown as UserRepository,
  );

describe('HomeContentAvailabilityService', () => {
  it('offers the screens to an account whose Day3ati role manages the community, in a linked municipality', async () => {
    await expect(make().forStaff('albazourieh', 's')).resolves.toEqual({ enabled: true, reason: null });
    await expect(make().assertEditor('s')).resolves.toBeUndefined();
  });

  it.each([
    ['a News editor', { ...editor, day3atiPermissions: ['news.write'] }],
    ['«مشاهد فقط», whatever its permissions', { ...editor, role: 'VIEWER' }],
    ['a switched-off account', { ...editor, isActive: false }],
    ['a citizen', { ...editor, kind: 'CITIZEN' }],
    ['nobody', null],
  ])('refuses %s', async (_who, user) => {
    await expect(make({ user }).forStaff('albazourieh', 's')).resolves.toEqual({ enabled: false, reason: 'NOT_AN_EDITOR' });
    await expect(make({ user }).assertEditor('s')).rejects.toMatchObject({ code: 'HOME_CONTENT_NOT_AN_EDITOR' });
  });

  it('says why a municipality has none, and never guesses when the villages cannot be read', async () => {
    await expect(make({ isConfigured: false }).forStaff('t', 's')).resolves.toMatchObject({ reason: 'NOT_CONFIGURED' });
    await expect(make({ villageOf: async () => null }).forStaff('t', 's')).resolves.toMatchObject({ reason: 'NOT_LINKED' });
    await expect(
      make({ villageOf: () => Promise.reject(new Error('down')) }).forStaff('t', 's'),
    ).rejects.toMatchObject({ code: 'HOME_CONTENT_UNAVAILABLE' });
  });
});
