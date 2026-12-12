import { COMPLAINTS_MODULE_KEY, isComplaintsOfficer, type ComplaintsAvailability } from '@mechanization/shared-schemas';
import { Inject, Injectable } from '@nestjs/common';
import { ConflictError } from '../../../domain/errors/domain-error';
import { USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import { DAY3ATI_COMPLAINTS, type Day3atiComplaints } from '../../../domain/interfaces/day3ati-complaints.interface';
import { DAY3ATI_VILLAGES, type Day3atiVillages } from '../../../domain/interfaces/day3ati-news.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { VillageModule } from '../day3ati/village-module';

/**
 * Whether Complaints is on, for the municipality and for the signed-in account:
 * what hides the screens (D3-413).
 *
 * - `enabled` is the municipality's: Day3ati's village for it lists
 *   `complaints`. When it does not, `reason` says why: `NOT_CONFIGURED` (the
 *   four `DAY3ATI_*` settings are not set), `NOT_LINKED` (no village) or
 *   `MODULE_OFF`.
 * - `officer` is that the account's Day3ati role manages complaints
 *   (`isComplaintsOfficer`, 0124).
 * - `provisioned` is that Day3ati accepted the account (its id is known).
 *
 * A village list that cannot be read is `COMPLAINTS_UNAVAILABLE`, never a guess.
 */
@Injectable()
export class ComplaintsAvailabilityService {
  private readonly module: VillageModule;

  constructor(
    @Inject(DAY3ATI_COMPLAINTS) private readonly complaints: Day3atiComplaints,
    @Inject(DAY3ATI_VILLAGES) villages: Day3atiVillages,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {
    this.module = new VillageModule(villages, COMPLAINTS_MODULE_KEY);
  }

  async forStaff(tenantSlug: string, staffId: string, now: number = Date.now()): Promise<ComplaintsAvailability> {
    const user = await this.users.findById(staffId);
    const officer = Boolean(
      user && user.isActive && isComplaintsOfficer({ role: user.role, day3atiPermissions: user.day3atiPermissions }),
    );
    const account = { officer, provisioned: officer && Boolean(user?.day3atiUserId) };

    if (!this.complaints.isConfigured) return { enabled: false, reason: 'NOT_CONFIGURED', ...account };

    let state;
    try {
      state = await this.module.state(tenantSlug, now);
    } catch {
      throw new ConflictError({ code: 'COMPLAINTS_UNAVAILABLE', message: 'Day3ati villages could not be read' });
    }
    return state === 'ON'
      ? { enabled: true, reason: null, ...account }
      : { enabled: false, reason: state, ...account };
  }
}
