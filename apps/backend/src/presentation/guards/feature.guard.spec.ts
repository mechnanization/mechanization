import 'reflect-metadata';
import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { CoreFeature, Feature } from '../decorators/feature.decorator';
import { FeatureGuard } from './feature.guard';

/**
 * The gate's decision table (docs/platform-admin-plan.md §5.2). That it answers exactly as a
 * missing route, before authentication, over every route of the API, is held by
 * `feature-gate-routes.spec.ts`; this is each branch on its own.
 */
class Controller {
  @CoreFeature()
  core() {}
  @Feature('fees')
  fees() {}
  @Feature('buildings', 'cadastre')
  both() {}
  undeclared() {}
  @CoreFeature()
  @Feature('fees')
  contradictory() {}
}

@Feature('treasury')
class TreasuryController {
  inherits() {}
  @CoreFeature()
  overrides() {}
}

function context(controller: new () => object, handler: string, tenant: { features?: readonly string[] } | undefined): ExecutionContext {
  const request = { method: 'GET', originalUrl: '/api/v1/t/albazourieh/fees/summary', tenant };
  return {
    getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('FeatureGuard', () => {
  const guard = new FeatureGuard();
  const tenant = (...features: string[]) => ({ features });
  const answers = (ctx: ExecutionContext) => {
    try {
      return guard.canActivate(ctx);
    } catch (error) {
      return error;
    }
  };

  it('passes a request that is not behind a municipality: health, metrics, the console', () => {
    expect(answers(context(Controller, 'undeclared', undefined))).toBe(true);
    expect(answers(context(Controller, 'fees', undefined))).toBe(true);
  });

  it('passes a core route whatever is on', () => {
    expect(answers(context(Controller, 'core', tenant()))).toBe(true);
  });

  it('passes a feature route only when every key it names is on', () => {
    expect(answers(context(Controller, 'fees', tenant('fees')))).toBe(true);
    expect(answers(context(Controller, 'both', tenant('buildings', 'cadastre')))).toBe(true);
    expect(answers(context(Controller, 'both', tenant('buildings')))).toBeInstanceOf(NotFoundException);
    expect(answers(context(Controller, 'fees', tenant('buildings')))).toBeInstanceOf(NotFoundException);
  });

  it('answers as Nest answers a route it does not have: the same exception, the same words', () => {
    const refusal = answers(context(Controller, 'fees', tenant())) as NotFoundException;
    expect(refusal).toBeInstanceOf(NotFoundException);
    expect(refusal.message).toBe('Cannot GET /api/v1/t/albazourieh/fees/summary');
  });

  it('refuses a route that declares nothing, or both, rather than leaving it open', () => {
    expect(answers(context(Controller, 'undeclared', tenant('fees', 'buildings')))).toBeInstanceOf(NotFoundException);
    expect(answers(context(Controller, 'contradictory', tenant('fees')))).toBeInstanceOf(NotFoundException);
  });

  it('refuses a municipality whose features are not known, as everything off', () => {
    expect(answers(context(Controller, 'fees', {}))).toBeInstanceOf(NotFoundException);
    expect(answers(context(Controller, 'core', {}))).toBe(true);
  });

  it('takes the class’s declaration, and lets a handler’s replace it', () => {
    expect(answers(context(TreasuryController, 'inherits', tenant('treasury')))).toBe(true);
    expect(answers(context(TreasuryController, 'inherits', tenant('fees')))).toBeInstanceOf(NotFoundException);
    expect(answers(context(TreasuryController, 'overrides', tenant()))).toBe(true);
  });
});
