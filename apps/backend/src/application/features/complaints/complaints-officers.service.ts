import { isComplaintsOfficer, type ComplaintOfficer } from '@mechanization/shared-schemas';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError } from '../../common/exceptions';
import { USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';

/**
 * Who handles complaints here: the check every complaints route makes, and the
 * list a team's members are chosen from.
 */
@Injectable()
export class ComplaintsOfficersService {
  constructor(@Inject(USER_REPOSITORY) private readonly users: UserRepository) {}

  /**
   * Refuses an account that may not use the complaints routes, read from its row
   * on every call, so a role changed in the staff form takes effect at once: its
   * Day3ati role does not manage complaints (`COMPLAINTS_NOT_AN_OFFICER`), or
   * Day3ati has not accepted the account yet (`COMPLAINTS_ACCOUNT_NOT_READY`) —
   * its token there would be another role's, or none.
   */
  async assertOfficer(staffId: string): Promise<void> {
    const user = await this.users.findById(staffId);
    if (
      !user ||
      user.kind !== 'STAFF' ||
      !user.isActive ||
      !isComplaintsOfficer({ role: user.role, day3atiPermissions: user.day3atiPermissions })
    ) {
      throw new ForbiddenError({
        code: 'COMPLAINTS_NOT_AN_OFFICER',
        message: 'This account does not handle complaints',
      });
    }
    if (!user.day3atiUserId) {
      throw new ForbiddenError({
        code: 'COMPLAINTS_ACCOUNT_NOT_READY',
        message: 'Day3ati has not accepted this account as a complaints officer',
      });
    }
  }

  /** Every account whose Day3ati role manages complaints, not deleted: a team's candidates, and who a Day3ati id is. */
  async list(): Promise<ComplaintOfficer[]> {
    const officers = await this.users.listComplaintOfficers();
    return officers
      .filter((officer) => isComplaintsOfficer({ role: officer.role, day3atiPermissions: officer.day3atiPermissions }))
      .map((officer) => ({
        staffId: officer.id,
        fullName: officer.fullName,
        role: officer.role,
        isActive: officer.isActive,
        day3atiUserId: officer.day3atiUserId,
      }));
  }
}
