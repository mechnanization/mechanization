import { NEWS_FIELD_ERROR_CODES } from '@mechanization/shared-schemas';
import { ConflictError } from '../../domain/errors/domain-error';
import { fieldRefusal, villageErrors } from './day3ati-village-errors';

/**
 * What Day3ati refuses a News call with, as the `NEWS_*` codes the frontend
 * words: the shared families (`day3ati-village-errors.ts`), after News's own two —
 * a code that belongs to one field (`NEWS_FIELD_ERROR_CODES`), and scheduling an
 * article that is already published.
 */
export const newsErrors = villageErrors('NEWS', (_status, problem) =>
  problem.code === 'news.already_published'
    ? new ConflictError({
        code: 'NEWS_ARTICLE_ALREADY_PUBLISHED',
        message: 'The article is already published, so it cannot be scheduled',
      })
    : fieldRefusal('NEWS', NEWS_FIELD_ERROR_CODES, problem),
);
