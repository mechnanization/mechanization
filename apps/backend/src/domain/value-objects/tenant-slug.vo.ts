import {
  TENANT_SLUG_MAX_LENGTH,
  TENANT_SLUG_MIN_LENGTH,
  TENANT_SLUG_PATTERN,
  isReservedTenantSlug,
  isTenantSlug,
  tenantSchemaNameFor,
} from './tenant-schema-name';
import { ValidationError } from '../errors/domain-error';

/**
 * The municipality identifier that appears in every URL path.
 *
 * Also the source of the Postgres schema name (`tenantSchemaNameFor`: `tenant_`
 * and the slug with its hyphens as underscores), which DDL and raw SQL write in
 * because an identifier cannot be a bound parameter. So a slug is runs of
 * lowercase letters and digits joined by single hyphens and nothing else, and
 * every place that writes a schema name into SQL checks it again
 * (`isTenantSchemaName`) rather than trust it was built here.
 */
export class TenantSlug {
  private constructor(readonly value: string) {}

  static parse(raw: string): TenantSlug {
    const normalised = raw.trim().toLowerCase();

    if (normalised.length < TENANT_SLUG_MIN_LENGTH || normalised.length > TENANT_SLUG_MAX_LENGTH) {
      throw new ValidationError({
        code: 'TENANT_SLUG_LENGTH',
        message: `Municipality slug must be ${TENANT_SLUG_MIN_LENGTH}–${TENANT_SLUG_MAX_LENGTH} characters`,
        params: { min: TENANT_SLUG_MIN_LENGTH, max: TENANT_SLUG_MAX_LENGTH },
      });
    }
    if (!TENANT_SLUG_PATTERN.test(normalised)) {
      throw new ValidationError({
        code: 'TENANT_SLUG_CHARACTERS',
        message: 'Municipality slug may contain only lowercase letters, digits and single hyphens',
      });
    }

    return new TenantSlug(normalised);
  }

  /**
   * A slug for a municipality that does not exist yet: `parse`, and not one the
   * system keeps for itself (`RESERVED_TENANT_SLUGS`, `TENANT_SLUG_RESERVED`).
   * Only creation refuses it. `parse` runs on every request of an existing
   * municipality (`assertSchemaNameConsistent`), where refusing would take one
   * down rather than stop one being made.
   */
  static parseNew(raw: string): TenantSlug {
    const slug = TenantSlug.parse(raw);
    if (isReservedTenantSlug(slug.value)) {
      throw new ValidationError({
        code: 'TENANT_SLUG_RESERVED',
        message: 'This municipality slug is reserved by the system',
      });
    }
    return slug;
  }

  static isValid(raw: string): boolean {
    return isTenantSlug(raw.trim().toLowerCase());
  }

  /** Postgres schema name for this municipality (`tenantSchemaNameFor`). */
  get schemaName(): string {
    return tenantSchemaNameFor(this.value);
  }

  toString(): string {
    return this.value;
  }
}
