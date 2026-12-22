import type { Day3atiVillageCalls } from './day3ati-village-calls.interface';

/** Every call a Home content screen makes goes through this port (`HOME_CONTENT_*` refusals). */
export const DAY3ATI_HOME_CONTENT = Symbol('DAY3ATI_HOME_CONTENT');

export type Day3atiHomeContent = Day3atiVillageCalls;
