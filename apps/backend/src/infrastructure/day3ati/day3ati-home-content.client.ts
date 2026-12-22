import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DAY3ATI_VILLAGES, type Day3atiVillages } from '../../domain/interfaces/day3ati-news.interface';
import { DAY3ATI_TOKENS, type Day3atiTokens } from '../../domain/interfaces/day3ati-tokens.interface';
import { homeContentErrors } from './day3ati-home-content-errors';
import { Day3atiVillageClient } from './day3ati-village.client';

/** The one client every Home content screen calls Day3ati through, as the signed-in user. */
@Injectable()
export class Day3atiHomeContentClient extends Day3atiVillageClient {
  constructor(
    config: ConfigService,
    @Inject(DAY3ATI_TOKENS) tokens: Day3atiTokens,
    @Inject(DAY3ATI_VILLAGES) villages: Day3atiVillages,
  ) {
    super(config, tokens, villages, homeContentErrors, 'HomeContent');
  }
}
