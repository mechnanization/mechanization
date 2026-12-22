import { isHomeContentEditor, type HomeContentAvailability } from '@mechanization/shared-schemas';
import { Inject, Injectable } from '@nestjs/common';
import { ConflictError, ForbiddenError } from '../../../domain/errors/domain-error';
import { USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import {
  DAY3ATI_HOME_CONTENT,
  type Day3atiHomeContent,
} from '../../../domain/interfaces/day3ati-home-content.interface';
import { DAY3ATI_VILLAGES, type Day3atiVillages } from '../../../domain/interfaces/day3ati-news.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';

/**
 * Whether the Home content screens are offered to the signed-in account (D3-502):
 * its Day3ati role holds `community.manage` (`isHomeContentEditor`), and the
 * municipality has a village there. Home is not one of Day3ati's village modules,
 * so unlike News and Complaints there is no module to ask about.
 */
@Injectable()
export class HomeContentAvailabilityService {
  constructor(
    @Inject(DAY3ATI_HOME_CONTENT) private readonly day3ati: Day3atiHomeContent,
    @Inject(DAY3ATI_VILLAGES) private readonly villages: Day3atiVillages,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {}

  async forStaff(tenantSlug: string, staffId: string): Promise<HomeContentAvailability> {
    if (!(await this.isEditor(staffId))) return { enabled: false, reason: 'NOT_AN_EDITOR' };
    if (!this.day3ati.isConfigured) return { enabled: false, reason: 'NOT_CONFIGURED' };

    let village;
    try {
      village = await this.villages.villageOf(tenantSlug);
    } catch {
      // Never a guess: the directory has logged what an operator needs.
      throw new ConflictError({ code: 'HOME_CONTENT_UNAVAILABLE', message: 'Day3ati villages could not be read' });
    }
    return village ? { enabled: true, reason: null } : { enabled: false, reason: 'NOT_LINKED' };
  }

  /** Refuses an account whose Day3ati role does not write the Home content, read from its row on every call. */
  async assertEditor(staffId: string): Promise<void> {
    if (!(await this.isEditor(staffId))) {
      throw new ForbiddenError({ code: 'HOME_CONTENT_NOT_AN_EDITOR', message: 'This account does not manage Home content' });
    }
  }

  private async isEditor(staffId: string): Promise<boolean> {
    const user = await this.users.findById(staffId);
    return Boolean(
      user &&
        user.kind === 'STAFF' &&
        user.isActive &&
        isHomeContentEditor({ role: user.role, day3atiPermissions: user.day3atiPermissions }),
    );
  }
}
