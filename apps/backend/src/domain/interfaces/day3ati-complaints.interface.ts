import type { Day3atiVillageCalls } from './day3ati-village-calls.interface';

/** Every call a Complaints screen makes goes through this port (`COMPLAINTS_*` refusals). */
export const DAY3ATI_COMPLAINTS = Symbol('DAY3ATI_COMPLAINTS');

export type Day3atiComplaints = Day3atiVillageCalls;
