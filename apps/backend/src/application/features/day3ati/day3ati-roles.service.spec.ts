import type { Day3atiRoleOption } from '@mechanization/shared-schemas';
import { Day3atiApiError, type Day3atiIntegration } from '../../../domain/interfaces/day3ati-integration.interface';
import { APP_CONFIG } from '../../common/app.config';
import { Day3atiRolesService } from './day3ati-roles.service';

describe('Day3atiRolesService', () => {
  const news: Day3atiRoleOption = {
    key: 'news_editor',
    name: { ar: 'محرر الأخبار', en: 'News editor', fr: null },
    description: null,
    permissions: ['dashboard.access', 'news.publish', 'news.write'],
  };

  const setup = (over: Partial<Day3atiIntegration> = {}) => {
    const integration = {
      isConfigured: true,
      listRoles: jest.fn().mockResolvedValue([news]),
      ...over,
    } as unknown as jest.Mocked<Day3atiIntegration>;
    return { integration, service: new Day3atiRolesService(integration) };
  };

  it('lists the roles Day3ati offers the municipality', async () => {
    const { service, integration } = setup();
    await expect(service.list('albazourieh')).resolves.toEqual({ status: 'READY', roles: [news] });
    expect(integration.listRoles).toHaveBeenCalledWith('albazourieh');
  });

  it('keeps the list a few minutes per municipality, then asks again', async () => {
    const { service, integration } = setup();
    const now = Date.now();
    await service.list('albazourieh', now);
    await service.list('albazourieh', now + 1_000);
    await service.list('maarakeh', now + 1_000);
    expect(integration.listRoles).toHaveBeenCalledTimes(2);

    await service.list('albazourieh', now + APP_CONFIG.cache.day3atiRolesTtlSeconds * 1000 + 60_000);
    expect(integration.listRoles).toHaveBeenCalledTimes(3);
  });

  it('shares one read between callers that arrive together', async () => {
    const { service, integration } = setup();
    await Promise.all([service.list('albazourieh'), service.list('albazourieh'), service.list('albazourieh')]);
    expect(integration.listRoles).toHaveBeenCalledTimes(1);
  });

  it('asks afresh once told to forget', async () => {
    const { service, integration } = setup();
    await service.list('albazourieh');
    service.forget('albazourieh');
    await service.list('albazourieh');
    expect(integration.listRoles).toHaveBeenCalledTimes(2);
  });

  it('says why there are none: not set up, no village, or no answer — and keeps no failure', async () => {
    await expect(setup({ isConfigured: false }).service.list('t')).resolves.toEqual({ status: 'NOT_CONFIGURED', roles: [] });

    const unmapped = setup({
      listRoles: jest.fn().mockRejectedValue(new Day3atiApiError('integration.tenant_not_mapped', 'no', 404)),
    });
    await expect(unmapped.service.list('t')).resolves.toEqual({ status: 'NOT_LINKED', roles: [] });

    const down = setup({
      listRoles: jest.fn().mockRejectedValueOnce(new Day3atiApiError('day3ati.unavailable', 'down')).mockResolvedValue([news]),
    });
    await expect(down.service.list('t')).resolves.toEqual({ status: 'UNAVAILABLE', roles: [] });
    await expect(down.service.list('t')).resolves.toEqual({ status: 'READY', roles: [news] });
  });

  describe('resolve: a key the staff form sent', () => {
    it('is the role as Day3ati lists it', async () => {
      await expect(setup().service.resolve('albazourieh', 'news_editor')).resolves.toEqual(news);
    });

    it('refuses a key Day3ati does not offer here', async () => {
      await expect(setup().service.resolve('albazourieh', 'mayor')).rejects.toMatchObject({
        code: 'STAFF_DAY3ATI_ROLE_NOT_OFFERED',
        params: { role: 'mayor' },
      });
    });

    it('refuses while Day3ati is not connected, or cannot be asked', async () => {
      await expect(setup({ isConfigured: false }).service.resolve('t', 'news_editor')).rejects.toMatchObject({
        code: 'STAFF_DAY3ATI_NOT_CONNECTED',
        params: { reason: 'NOT_CONFIGURED' },
      });
      const unmapped = setup({
        listRoles: jest.fn().mockRejectedValue(new Day3atiApiError('integration.tenant_not_mapped', 'no', 404)),
      });
      await expect(unmapped.service.resolve('t', 'news_editor')).rejects.toMatchObject({
        code: 'STAFF_DAY3ATI_NOT_CONNECTED',
        params: { reason: 'NOT_LINKED' },
      });
      const down = setup({ listRoles: jest.fn().mockRejectedValue(new Day3atiApiError('day3ati.unavailable', 'down')) });
      await expect(down.service.resolve('t', 'news_editor')).rejects.toMatchObject({
        code: 'STAFF_DAY3ATI_ROLES_UNAVAILABLE',
      });
    });
  });
});
