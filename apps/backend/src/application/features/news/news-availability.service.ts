import { isComplaintsOfficer, NEWS_MODULE_KEY, type NewsAvailability } from '@mechanization/shared-schemas';
import { Inject, Injectable } from '@nestjs/common';
import { ConflictError } from '../../../domain/errors/domain-error';
import { USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import {
  DAY3ATI_NEWS,
  DAY3ATI_VILLAGES,
  type Day3atiNews,
  type Day3atiVillages,
} from '../../../domain/interfaces/day3ati-news.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { VillageModule } from '../day3ati/village-module';

/**
 * Whether News is on, for a municipality and for the signed-in editor: the
 * question behind hiding the News screens.
 *
 * The municipality's half is Day3ati's own village list (`VillageModule`), not
 * anything of ours, and says why when it is no:
 * - `NOT_CONFIGURED`: the four `DAY3ATI_*` settings are not set, so the
 *   integration is off;
 * - `NOT_LINKED`: Day3ati has no village for this municipality;
 * - `MODULE_OFF`: it has one, and `news` is not among its modules.
 *
 * The account's half is one answer, `HANDLES_COMPLAINTS`: Day3ati made it a
 * complaints officer, whose role replaces the News one, so its News calls would
 * be refused. Only once Day3ati has accepted it (`day3atiUserId`, 0119): an
 * account switched on that Day3ati has not accepted is still an editor there.
 *
 * It does not otherwise say whether the signed-in user may use News (that is
 * their account and role, and Day3ati's answer to a real call), and when the
 * village list cannot be read at all it refuses with `NEWS_UNAVAILABLE` instead
 * of guessing.
 */
@Injectable()
export class NewsAvailabilityService {
  private readonly module: VillageModule;

  constructor(
    @Inject(DAY3ATI_NEWS) private readonly news: Day3atiNews,
    @Inject(DAY3ATI_VILLAGES) villages: Day3atiVillages,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {
    this.module = new VillageModule(villages, NEWS_MODULE_KEY);
  }

  /** The signed-in editor's answer: their account first, then the municipality's. */
  async forStaff(tenantSlug: string, staffId: string): Promise<NewsAvailability> {
    const user = await this.users.findById(staffId);
    if (
      user &&
      isComplaintsOfficer({ role: user.role, handlesComplaints: user.handlesComplaints }) &&
      user.day3atiUserId
    ) {
      return { enabled: false, reason: 'HANDLES_COMPLAINTS' };
    }
    return this.of(tenantSlug);
  }

  async of(tenantSlug: string, now: number = Date.now()): Promise<NewsAvailability> {
    if (!this.news.isConfigured) return { enabled: false, reason: 'NOT_CONFIGURED' };

    let state;
    try {
      state = await this.module.state(tenantSlug, now);
    } catch {
      // The cause (a URL, a status) is of no use to a screen; the directory has logged what an operator needs.
      throw new ConflictError({ code: 'NEWS_UNAVAILABLE', message: 'Day3ati villages could not be read' });
    }
    return state === 'ON' ? { enabled: true, reason: null } : { enabled: false, reason: state };
  }
}
