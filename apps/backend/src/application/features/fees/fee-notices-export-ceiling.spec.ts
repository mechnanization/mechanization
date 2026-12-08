import { FEE_PREVIEW_PAYERS_EXPORT_MAX, type FeeNoticePreviewInput } from '@mechanization/shared-schemas';
import { ValidationError } from '../../common/exceptions';
import { FeeNoticesService } from './fee-notices.service';
import * as summary from './preview-summary';

/**
 * BF-33a's ceiling: an export of the payers is whole or refused, never cut. The list itself is checked against the pages in
 * `preview-summary.spec.ts`; this reads only the guard, with the preview and the list stood in for.
 */
describe('FeeNoticesService.previewPayersExport', () => {
  const notice = {} as FeeNoticePreviewInput;
  const row = (n: number) => ({ citizenId: `c${n}`, name: `n${n}`, units: 1, amount: 1, roles: [] });
  const serviceWith = (people: number) => {
    const service = Object.create(FeeNoticesService.prototype) as FeeNoticesService;
    (service as unknown as { readPreview: () => Promise<unknown> }).readPreview = async () => ({ notice: { bills: [], names: new Map() } });
    jest.spyOn(summary, 'payersMatching').mockReturnValue(Array.from({ length: people }, (_, n) => row(n)));
    return service;
  };
  afterEach(() => jest.restoreAllMocks());

  it('returns everyone at the ceiling', async () => {
    const answer = await serviceWith(FEE_PREVIEW_PAYERS_EXPORT_MAX).previewPayersExport({ notice });
    expect(answer.total).toBe(FEE_PREVIEW_PAYERS_EXPORT_MAX);
    expect(answer.items).toHaveLength(FEE_PREVIEW_PAYERS_EXPORT_MAX);
  });

  it('refuses one person more, with a stable code and the figures, and returns no partial list', async () => {
    const attempt = serviceWith(FEE_PREVIEW_PAYERS_EXPORT_MAX + 1).previewPayersExport({ notice });
    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
    await expect(attempt).rejects.toMatchObject({ code: 'FEE_PREVIEW_EXPORT_TOO_LARGE', params: { total: FEE_PREVIEW_PAYERS_EXPORT_MAX + 1, max: FEE_PREVIEW_PAYERS_EXPORT_MAX } });
  });
});
