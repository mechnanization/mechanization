import { ConfigService } from '@nestjs/config';
import { Day3atiApiError } from '../../domain/interfaces/day3ati-integration.interface';
import { Day3atiAuthError, type Day3atiTokens } from '../../domain/interfaces/day3ati-tokens.interface';
import { Day3atiIntegrationClient } from './day3ati-integration.client';

describe('Day3atiIntegrationClient', () => {
  const account = { displayName: 'Rima Haddad', role: 'news_editor' as const, language: 'ar' as const };

  const tokens = (over: Partial<Day3atiTokens> = {}): jest.Mocked<Day3atiTokens> =>
    ({
      isConfigured: true,
      clientToken: jest.fn().mockResolvedValue('client-token'),
      staffToken: jest.fn(),
      forgetClientToken: jest.fn(),
      forgetStaffToken: jest.fn(),
      ...over,
    }) as jest.Mocked<Day3atiTokens>;

  const make = (t = tokens(), base = 'https://day3ati.example.test/') =>
    new Day3atiIntegrationClient({ get: () => base } as unknown as ConfigService, t);

  const answer = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/problem+json' },
    });

  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => jest.restoreAllMocks());

  it('PUTs the account with the client token, to the user path', async () => {
    fetchMock.mockResolvedValue(answer(204));

    await make().upsertStaff('albazourieh', 'user-1', account);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://day3ati.example.test/api/v1/integration/tenants/albazourieh/staff/user-1');
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer client-token');
    expect(JSON.parse(String(init.body))).toEqual(account);
  });

  it('DELETEs with no body', async () => {
    fetchMock.mockResolvedValue(answer(204));

    await make().removeStaff('maarakeh', 'user-1');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://day3ati.example.test/api/v1/integration/tenants/maarakeh/staff/user-1');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('treats a removal of a user Day3ati does not know as done', async () => {
    fetchMock.mockResolvedValue(answer(404, { code: 'village.not_member' }));
    await expect(make().removeStaff('albazourieh', 'user-1')).resolves.toBeUndefined();
  });

  it('on a 401 drops the client token and tries once with a fresh one', async () => {
    const t = tokens({ clientToken: jest.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new') });
    fetchMock.mockResolvedValueOnce(answer(401, { code: 'auth.unauthorized' })).mockResolvedValueOnce(answer(204));

    await make(t).upsertStaff('albazourieh', 'user-1', account);

    expect(t.forgetClientToken).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(((fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>).authorization).toBe(
      'Bearer new',
    );
  });

  it('does not loop on a second 401', async () => {
    fetchMock.mockResolvedValue(answer(401, { code: 'auth.unauthorized' }));
    await expect(make().upsertStaff('albazourieh', 'user-1', account)).rejects.toMatchObject({
      code: 'auth.unauthorized',
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("carries the partner's code, and nothing of the answer that may repeat a name", async () => {
    fetchMock.mockResolvedValue(
      answer(400, { code: 'integration.role_not_allowed', detail: 'Rima Haddad may not be a news_editor' }),
    );

    const error = await make()
      .upsertStaff('albazourieh', 'user-1', account)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Day3atiApiError);
    expect(error).toMatchObject({ code: 'integration.role_not_allowed', status: 400 });
    expect(String((error as Error).message)).not.toContain('Rima');
  });

  it('names the status when the answer has no code, and marks a 5xx as worth retrying', async () => {
    fetchMock.mockResolvedValue(new Response('<html>bad gateway</html>', { status: 502 }));
    const error = (await make()
      .removeStaff('albazourieh', 'user-1')
      .catch((e: unknown) => e)) as Day3atiApiError;
    expect(error.code).toBe('day3ati.http_502');
    expect(error.isTransient).toBe(true);
  });

  it('reports a Day3ati that does not answer as unavailable, without the URL', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed: https://day3ati.example.test/.../user-1'));
    const error = (await make()
      .removeStaff('albazourieh', 'user-1')
      .catch((e: unknown) => e)) as Day3atiApiError;
    expect(error.code).toBe('day3ati.unavailable');
    expect(error.message).not.toContain('user-1');
    expect(error.isTransient).toBe(true);
  });

  it('passes a token failure on with its own code', async () => {
    const t = tokens({
      clientToken: jest.fn().mockRejectedValue(new Day3atiAuthError('oauth.invalid_client', 'refused', 401)),
    });
    await expect(make(t).upsertStaff('albazourieh', 'user-1', account)).rejects.toMatchObject({
      code: 'oauth.invalid_client',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a tenant or user id that could change the path, before any request', async () => {
    const client = make();
    for (const [tenant, user] of [
      ['albazourieh', '../other'],
      ['albazourieh', 'a/b'],
      ['albazourieh', 'a:b'],
      ['../maarakeh', 'user-1'],
      ['Albazourieh', 'user-1'],
    ]) {
      await expect(client.removeStaff(tenant, user)).rejects.toMatchObject({ code: 'day3ati.invalid_subject' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('the list of villages', () => {
    it('GETs it with the client token and keeps each village with its id, municipality and modules', async () => {
      fetchMock.mockResolvedValue(
        answer(200, [
          {
            villageId: 'v1',
            externalTenant: 'albazourieh',
            slug: 'albazourieh',
            name: { ar: 'البازورية', en: 'Al Bazourieh' },
            // As the partner guide shows them: objects, of which only the key is ours.
            modules: [
              { key: 'news', displayName: { ar: 'الأخبار' }, sortOrder: 1 },
              { key: 'events', displayName: null, sortOrder: 2 },
              { displayName: null, sortOrder: 3 },
              'not-an-object',
            ],
          },
          { villageId: 'v2', externalTenant: 'maarakeh', slug: 'maarakeh', name: 'y' },
        ]),
      );

      await expect(make().listVillages()).resolves.toEqual([
        { villageId: 'v1', externalTenant: 'albazourieh', modules: ['news', 'events'] },
        { villageId: 'v2', externalTenant: 'maarakeh', modules: [] },
      ]);

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://day3ati.example.test/api/v1/integration/villages');
      expect(init.method).toBe('GET');
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer client-token');
    });

    it('leaves out an entry it cannot use', async () => {
      fetchMock.mockResolvedValue(answer(200, [{ villageId: 'v1' }, null, { externalTenant: 'x' }, { villageId: 'v3', externalTenant: 'z' }]));
      await expect(make().listVillages()).resolves.toEqual([{ villageId: 'v3', externalTenant: 'z', modules: [] }]);
    });

    it('is a bad answer when it is not a list', async () => {
      fetchMock.mockResolvedValue(answer(200, { villages: [] }));
      await expect(make().listVillages()).rejects.toMatchObject({ code: 'day3ati.bad_response' });
    });

    it('does not treat a missing list as an empty one', async () => {
      fetchMock.mockResolvedValue(answer(404, { code: 'x.y' }));
      await expect(make().listVillages()).rejects.toMatchObject({ code: 'x.y', status: 404 });
    });
  });

  describe('the roles this client may give (Day3ati guide, 2026-12-02)', () => {
    const complaints = {
      key: 'complaints_officer',
      name: { ar: 'مسؤول الشكاوى', en: 'Complaints officer', fr: 'Responsable des signalements' },
      description: { ar: 'يتابع شكاوى السكان', en: "Handles residents' reports", fr: '' },
      permissions: ['complaints.view', 'complaints.manage', 'dashboard.access'],
    };

    it('GETs them for the tenant with the client token, keeping key, names, description and permissions', async () => {
      fetchMock.mockResolvedValue(answer(200, [complaints]));

      await expect(make().listRoles('maarakeh')).resolves.toEqual([
        {
          key: 'complaints_officer',
          name: { ar: 'مسؤول الشكاوى', en: 'Complaints officer', fr: 'Responsable des signalements' },
          description: { ar: 'يتابع شكاوى السكان', en: "Handles residents' reports", fr: null },
          permissions: ['complaints.manage', 'complaints.view', 'dashboard.access'],
        },
      ]);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://day3ati.example.test/api/v1/integration/tenants/maarakeh/roles');
      expect(init.method).toBe('GET');
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer client-token');
    });

    it('takes a role with no description, and leaves out one with no key, no Arabic name, or a key seen before', async () => {
      fetchMock.mockResolvedValue(
        answer(200, [
          { key: 'news_editor', name: { ar: 'محرر الأخبار' }, description: null, permissions: ['news.write'] },
          { name: { ar: 'بلا مفتاح' }, permissions: [] },
          { key: 'no_arabic', name: { en: 'English only' }, permissions: [] },
          { key: 'bad key/../x', name: { ar: 'مفتاح' }, permissions: [] },
          { key: 'news_editor', name: { ar: 'مكرر' }, permissions: [] },
        ]),
      );
      await expect(make().listRoles('albazourieh')).resolves.toEqual([
        { key: 'news_editor', name: { ar: 'محرر الأخبار', en: null, fr: null }, description: null, permissions: ['news.write'] },
      ]);
    });

    it("carries Day3ati's code when it refuses, as for every integration call", async () => {
      fetchMock.mockResolvedValue(answer(404, { code: 'integration.tenant_not_mapped' }));
      await expect(make().listRoles('albazourieh')).rejects.toMatchObject({ code: 'integration.tenant_not_mapped' });
    });

    it('is a bad answer when it is not a list, and refuses a tenant that could change the path', async () => {
      fetchMock.mockResolvedValue(answer(200, { roles: [] }));
      await expect(make().listRoles('albazourieh')).rejects.toMatchObject({ code: 'day3ati.bad_response' });
      fetchMock.mockClear();
      await expect(make().listRoles('../villages')).rejects.toMatchObject({ code: 'day3ati.invalid_subject' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('refuses while Day3ati is not configured', async () => {
    const off = tokens({ isConfigured: false });
    await expect(make(off).removeStaff('albazourieh', 'user-1')).rejects.toMatchObject({
      code: 'day3ati.not_configured',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
