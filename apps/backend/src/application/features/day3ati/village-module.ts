import type { Day3atiVillage } from '../../../domain/interfaces/day3ati-integration.interface';
import type { Day3atiVillages } from '../../../domain/interfaces/day3ati-news.interface';

/** A municipality whose village lacks a module is looked at again no sooner than this. */
export const DAY3ATI_MODULE_RECHECK_MS = 60_000;

export type VillageModuleState = 'ON' | 'NOT_LINKED' | 'MODULE_OFF';

/**
 * Whether a municipality's Day3ati village lists one module (News, Complaints):
 * the question behind hiding a feature's screens.
 *
 * Answered from Day3ati's own village list (`DAY3ATI_VILLAGES`, kept for a
 * day). A village that lacks the module is read again at most once a minute per
 * municipality, so switching it on in Day3ati reaches the portal within a
 * minute rather than a day, without a read of Day3ati on every page. A list that
 * cannot be read throws: the caller words it as unavailable, never as «off».
 */
export class VillageModule {
  private readonly lastRecheck = new Map<string, number>();

  constructor(
    private readonly villages: Day3atiVillages,
    private readonly moduleKey: string,
  ) {}

  async state(tenantSlug: string, now: number = Date.now()): Promise<VillageModuleState> {
    let village = await this.villages.villageOf(tenantSlug);
    if (village && !this.has(village) && this.mayRecheck(tenantSlug, now)) {
      this.villages.refresh();
      village = await this.villages.villageOf(tenantSlug);
    }
    if (!village) return 'NOT_LINKED';
    return this.has(village) ? 'ON' : 'MODULE_OFF';
  }

  private has(village: Day3atiVillage): boolean {
    return village.modules.includes(this.moduleKey);
  }

  private mayRecheck(tenantSlug: string, now: number): boolean {
    const last = this.lastRecheck.get(tenantSlug) ?? 0;
    if (now - last < DAY3ATI_MODULE_RECHECK_MS) return false;
    this.lastRecheck.set(tenantSlug, now);
    return true;
  }
}
