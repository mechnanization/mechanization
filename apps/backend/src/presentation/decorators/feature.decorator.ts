import { SetMetadata } from '@nestjs/common';
import type { FeatureKey } from '@mechanization/shared-schemas';

/**
 * Which of the platform's features a tenant route belongs to
 * (docs/platform-admin-plan.md §5.2, §10.1). Every route under `t/:tenantSlug`
 * declares exactly one of the two decorators, on its class or on the handler; the
 * handler's declaration replaces the class's, as `@Roles` does.
 *
 * - `@Feature('fees')`: the route needs that feature switched on for the
 *   municipality. Several keys mean it needs all of them.
 * - `@CoreFeature()`: the route belongs to no switchable module: identity, the
 *   citizen register, staff, audit, documents and the municipality's own settings.
 *
 * This is metadata only. `FeatureGuard` (the enforcement PR) reads it, and until it
 * is registered nothing changes for a municipality. `route-inventory.spec.ts` holds
 * the rule over every controller on disk: a route that says neither, or both, or
 * names a key the catalogue does not know, fails it.
 */
const FEATURE_KEYS_METADATA = 'platformFeatureKeys';
const CORE_FEATURE_METADATA = 'platformCoreFeature';

export const Feature = (...keys: [FeatureKey, ...FeatureKey[]]) => SetMetadata(FEATURE_KEYS_METADATA, keys);
export const CoreFeature = () => SetMetadata(CORE_FEATURE_METADATA, true);

/** What one target (a class or a handler) says about its feature. */
export interface FeatureDeclaration {
  core: boolean;
  keys: readonly string[] | undefined;
}

function declaredFeature(target: object): FeatureDeclaration {
  return {
    core: Reflect.getMetadata(CORE_FEATURE_METADATA, target) === true,
    keys: Reflect.getMetadata(FEATURE_KEYS_METADATA, target) as readonly string[] | undefined,
  };
}

const says = (declaration: FeatureDeclaration) => declaration.core || declaration.keys !== undefined;

/**
 * The declaration that applies to a route: the handler's when it says anything,
 * otherwise the class's. `core` and `keys` together mean the route said both, which
 * the inventory refuses.
 */
export function featureOf(handler: object, controller: object): FeatureDeclaration {
  const own = declaredFeature(handler);
  return says(own) ? own : declaredFeature(controller);
}
