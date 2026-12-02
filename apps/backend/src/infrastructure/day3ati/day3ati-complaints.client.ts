import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DAY3ATI_VILLAGES, type Day3atiVillages } from '../../domain/interfaces/day3ati-news.interface';
import { DAY3ATI_TOKENS, type Day3atiTokens } from '../../domain/interfaces/day3ati-tokens.interface';
import {
  complaintsErrorFromAnswer,
  complaintsErrorFromFailure,
  complaintsUnavailable,
  complaintsVillageNotLinked,
} from './day3ati-complaints-errors';
import { Day3atiVillageClient } from './day3ati-village.client';

/**
 * The one client every Complaints screen calls Day3ati through, as the signed-in
 * officer: `Day3atiVillageClient`, with every refusal worded as a `COMPLAINTS_*`
 * domain error (`day3ati-complaints-errors.ts`).
 */
@Injectable()
export class Day3atiComplaintsClient extends Day3atiVillageClient {
  constructor(
    config: ConfigService,
    @Inject(DAY3ATI_TOKENS) tokens: Day3atiTokens,
    @Inject(DAY3ATI_VILLAGES) villages: Day3atiVillages,
  ) {
    super(
      config,
      tokens,
      villages,
      {
        unavailable: complaintsUnavailable,
        villageNotLinked: complaintsVillageNotLinked,
        fromAnswer: complaintsErrorFromAnswer,
        fromFailure: complaintsErrorFromFailure,
      },
      'Complaints',
    );
  }
}
