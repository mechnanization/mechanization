import { NEWS_LANGUAGE, type NewsLanguage } from '@mechanization/shared-schemas';
import type { StaffActor } from '../../application/common/actor';
import type { ComplaintsActor } from '../../application/features/complaints/complaints-changes';
import { optionalOneOf } from './query-params';

/** What the complaints controllers share. */

export const complaintsActor = (tenantSlug: string, actor: StaffActor): ComplaintsActor => ({ ...actor, tenantSlug });

/** The language of Day3ati's own messages: one it speaks (`NEWS_LANGUAGE`), Arabic when none is named. */
export const day3atiLanguage = (value: string | undefined): NewsLanguage =>
  optionalOneOf(value, NEWS_LANGUAGE) ?? 'ar';
