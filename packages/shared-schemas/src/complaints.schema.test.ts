import { describe, expect, it } from 'vitest';
import {
  COMPLAINT_PHOTO_MAX_BYTES,
  assignComplaintSchema,
  changeComplaintStatusSchema,
  complaintPhotoProblem,
  complaintReorderSchema,
  complaintSettingsSchema,
  createComplaintCategorySchema,
  updateComplaintCategorySchema,
} from './complaints.schema';

const id = '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b';

const category = {
  nameAr: 'طرق',
  nameEn: '',
  nameFr: null,
  hintAr: '',
  hintEn: '',
  hintFr: null,
  icon: ' ',
  defaultPriority: 'normal',
  targetResolutionHours: null,
  requiresPhoto: true,
  requiresLocation: false,
  defaultTeamId: null,
};

describe('a problem type', () => {
  it('keeps Arabic required, and stores an empty translation as none', () => {
    const parsed = createComplaintCategorySchema.parse({ ...category, key: 'roads' });
    expect(parsed).toMatchObject({ nameEn: null, hintAr: null, hintEn: null, icon: null });
    expect(createComplaintCategorySchema.safeParse({ ...category, key: 'roads', nameAr: ' ' }).success).toBe(false);
  });

  it('takes a key of lowercase words joined by hyphens', () => {
    expect(createComplaintCategorySchema.safeParse({ ...category, key: 'street-lights-2' }).success).toBe(true);
    for (const key of ['Roads', 'street lights', 'roads-', '-roads', '']) {
      expect(createComplaintCategorySchema.safeParse({ ...category, key }).success).toBe(false);
    }
  });

  it('refuses a translated hint with no Arabic one', () => {
    for (const hint of [{ hintEn: 'Potholes' }, { hintFr: 'Nids de poule' }]) {
      const parsed = updateComplaintCategorySchema.safeParse({ ...category, ...hint, isActive: true });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['hintAr']);
    }
    expect(
      updateComplaintCategorySchema.safeParse({ ...category, hintAr: 'حفر', hintEn: 'Potholes', isActive: true })
        .success,
    ).toBe(true);
  });

  it('takes a target of 1 to 8760 whole hours, or none', () => {
    const target = (targetResolutionHours: unknown) =>
      createComplaintCategorySchema.safeParse({ ...category, key: 'roads', targetResolutionHours }).success;
    expect([target(null), target(1), target(8_760)]).toEqual([true, true, true]);
    expect([target(0), target(8_761), target(1.5), target(undefined)]).toEqual([false, false, false, false]);
  });
});

describe('a report’s acts', () => {
  it('reads an empty public reply as none', () => {
    expect(changeComplaintStatusSchema.parse({ statusId: id, publicReply: '  ' }).publicReply).toBeNull();
  });

  it('assigns a person only within a team', () => {
    expect(assignComplaintSchema.safeParse({ teamId: null, userId: null }).success).toBe(true);
    expect(assignComplaintSchema.safeParse({ teamId: id, userId: null }).success).toBe(true);
    expect(assignComplaintSchema.safeParse({ teamId: null, userId: id }).success).toBe(false);
  });

  it('refuses an order naming an item twice', () => {
    expect(complaintReorderSchema.safeParse({ ids: [id, id] }).success).toBe(false);
    expect(complaintReorderSchema.safeParse({ ids: [] }).success).toBe(false);
  });
});

describe('the reporting settings', () => {
  const settings = { freeReportsPerDay: 3, extraReportPrice: 0.5, currency: 'USD' };

  it('takes no limit, a price of zero or two decimals, and the two currencies', () => {
    expect(complaintSettingsSchema.safeParse(settings).success).toBe(true);
    expect(complaintSettingsSchema.safeParse({ ...settings, freeReportsPerDay: null, extraReportPrice: 0 }).success).toBe(true);
    expect(complaintSettingsSchema.safeParse({ ...settings, extraReportPrice: 0.125 }).success).toBe(false);
    expect(complaintSettingsSchema.safeParse({ ...settings, freeReportsPerDay: -1 }).success).toBe(false);
    expect(complaintSettingsSchema.safeParse({ ...settings, currency: 'EUR' }).success).toBe(false);
  });
});

describe('complaintPhotoProblem', () => {
  it('takes a JPEG, PNG, WebP or HEIC photo up to ten megabytes, a HEIC with no type by its name', () => {
    expect(complaintPhotoProblem({ name: 'a.jpg', type: 'image/jpeg', size: 1 })).toBeNull();
    expect(complaintPhotoProblem({ name: 'IMG.HEIC', type: '', size: 1 })).toBeNull();
    expect(complaintPhotoProblem({ name: 'a.webp', type: 'image/webp', size: COMPLAINT_PHOTO_MAX_BYTES })).toBeNull();
    expect(complaintPhotoProblem({ name: 'a.png', type: 'image/png', size: COMPLAINT_PHOTO_MAX_BYTES + 1 })).toBe('tooLarge');
  });

  it('refuses anything else, and an empty file', () => {
    expect(complaintPhotoProblem({ name: 'a.pdf', type: 'application/pdf', size: 1 })).toBe('unsupported');
    expect(complaintPhotoProblem({ name: 'a.mov', type: '', size: 1 })).toBe('unsupported');
    expect(complaintPhotoProblem({ name: 'a.jpg', type: 'image/jpeg', size: 0 })).toBe('unsupported');
  });
});
