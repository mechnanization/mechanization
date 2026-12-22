import 'reflect-metadata';
import { Param, ParseUUIDPipe, RequestMethod } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { GUARDS_METADATA, METHOD_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { FeesController } from './fees.controller';
import { DiscoveredRoute, discoverRoutes } from './route-discovery';
import { UuidPipe } from '../pipes/uuid.pipe';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { ComplaintsOfficerGuard } from '../guards/complaints-officer.guard';
import { NewsEditorGuard } from '../guards/news-editor.guard';
import { HomeContentEditorGuard } from '../guards/home-content-editor.guard';
import { TrustedOriginGuard } from '../guards/trusted-origin.guard';
import { PLATFORM_ROUTE_KEY } from '../decorators/platform-route.decorator';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';

/*
  The route inventory: who can reach every route the API serves.

  `RolesGuard` refuses a non-public route that declares neither `@Roles` nor
  `@SelfService` (SEC-10), so a forgotten role is a 403, not an open door. What
  is checked here is the other half: that every route says who may call it, that
  each self-service route is one a person reviewed, and that «مشاهد فقط»
  (VIEWER) writes nothing — which holds only because no write route lists it.
  All of it over every controller found on disk rather than a hand-kept list: a
  new controller is covered the day it is written.
*/

/** Read off the controllers on disk (`route-discovery.ts`, shared with `cross-tenant-routes.spec.ts`). */
type Route = DiscoveredRoute;

/**
 * The routes marked `@SelfService(reason)`, each reviewed: the caller acting on
 * their own record, the handler checking `user.kind` and scoping by `user.sub`
 * itself (apps/backend/CLAUDE.md, Conventions). The reason lives on the
 * decorator; this list is the review. A route newly marked self-service fails
 * here until someone has read its handler and added it.
 */
const SELF_SERVICE = [
  'AuthController.beginTotpEnrolment',
  'AuthController.confirmTotpEnrolment',
  'AuthController.disableTotp',
  'AuthController.changePassword',
  'AuthController.changeEmail',
  'AuthController.sendResetPasswordEmail',
  'AuthController.me',
  'AuthController.logoutCitizen',
  'CadastreController.getAsset',
  'CitizenController.mySummary',
  'FeesController.getSettings',
  'FeesController.mine',
  'FeesController.myCredits',
  'FeesController.whishCheckout',
  'FeesController.declare',
  'CitizenRequestsController.mine',
  'CitizenRequestsController.mineForms',
  'CitizenRequestsController.submitMine',
  'CitizenRequestsController.mineOne',
  'CitizenRequestsController.uploadMine',
  'CitizenRequestsController.billMine',
  'CitizenRequestsController.cancelMine',
];

/**
 * GETs that change something, so they are not "reads" for the VIEWER rule.
 * `export.csv` writes a `report.exported` audit row and moves the register off
 * the system — the leader's account reads on screen and takes nothing away
 * (decision, 2026-10-05).
 */
const SIDE_EFFECT_GETS = ['DashboardController.exportCsv'];

const routes = (): Route[] => discoverRoutes();

describe('the route inventory', () => {
  const all = routes();
  // The operator realm has no staff roles: `PlatformAuthGuard` decides who reaches it (below).
  const roleLess = all.filter(
    (route) => !route.isPublic && !route.isPlatform && (!route.roles || route.roles.length === 0),
  );

  it('finds every controller on disk', () => {
    expect(all.length).toBeGreaterThan(150);
    expect(new Set(all.map((route) => route.name.split('.')[0])).size).toBeGreaterThan(15);
  });

  it('gives every non-public route @Roles or @SelfService — RolesGuard refuses the rest', () => {
    expect(roleLess.filter((route) => !route.selfService).map((route) => route.name)).toEqual([]);
  });

  it('marks exactly the reviewed routes @SelfService, each with a reason', () => {
    const marked = all.filter((route) => route.selfService !== undefined);
    expect(marked.map((route) => route.name).sort()).toEqual([...SELF_SERVICE].sort());
    for (const route of marked) expect([route.name, (route.selfService ?? '').trim().length > 0]).toEqual([route.name, true]);
  });

  it('never marks a route both @SelfService and @Roles or @Public — the guard would read only one', () => {
    const both = all.filter(
      (route) => route.selfService !== undefined && (route.isPublic || (route.roles?.length ?? 0) > 0),
    );
    expect(both.map((route) => route.name)).toEqual([]);
  });

  it('keeps every correction — «حذف تصحيحي» and «دمج كدوبلكس», preview included — SUPER_ADMIN only', () => {
    const corrections = routes().filter((route) => route.name.startsWith('CorrectionsController.'));
    expect(corrections.map((route) => route.name).sort()).toEqual([
      'CorrectionsController.deleteUnit',
      'CorrectionsController.mergeUpper',
      'CorrectionsController.previewMerge',
      'CorrectionsController.previewUnit',
    ]);
    for (const route of corrections) expect([route.name, route.roles]).toEqual([route.name, ['SUPER_ADMIN']]);
  });

  it('has no route that deletes a citizen — a citizen is archived, never deleted', () => {
    const deletes = all.filter(
      // By path, not by controller: the owner-link routes are their own controller since GOD-13.
      (route) => route.controllerPath === 't/:tenantSlug/citizens' && route.method === RequestMethod.DELETE,
    );
    // Unlinking a landlord ends a link; it touches no citizen row.
    expect(deletes.map((route) => route.path)).toEqual(['landlord-links/:propertyEntryId']);
  });
});

/**
 * The platform operator's realm (docs/platform-admin-plan.md §4.3). `JwtAuthGuard`
 * and `RolesGuard` step aside for a `@PlatformRoute()`, so the marker must be on
 * exactly the controllers under `platform/`: put on a tenant route it would hand
 * that route to the operator's guard (which refuses it behind TenantMiddleware),
 * and missing from a platform route it would leave the staff guard demanding a
 * municipality the route does not have.
 */
describe('the platform operator realm', () => {
  const all = routes();
  const underPlatform = (route: Route) => route.controllerPath === 'platform' || route.controllerPath.startsWith('platform/');
  const guardsOf = (route: Route) => [
    ...((Reflect.getMetadata(GUARDS_METADATA, route.controller) as unknown[] | undefined) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, route.handler) as unknown[] | undefined) ?? []),
  ];

  it('marks exactly the controllers under platform/, on the class', () => {
    expect(all.filter((route) => underPlatform(route) !== route.isPlatform).map((route) => route.name)).toEqual([]);
    for (const route of all.filter(underPlatform)) {
      expect([route.name, Reflect.getMetadata(PLATFORM_ROUTE_KEY, route.controller)]).toEqual([route.name, true]);
    }
  });

  it('gives a platform route no @Roles and no @SelfService: those are the staff realm\'s', () => {
    const staffMarked = all.filter((route) => route.isPlatform && (route.roles !== undefined || route.selfService !== undefined));
    expect(staffMarked.map((route) => route.name)).toEqual([]);
  });

  it('pins the operator\'s routes, and which of them are public', () => {
    const platform = all.filter((route) => route.isPlatform).map((route) => [route.name, route.isPublic]);
    expect(platform.sort()).toEqual(
      [
        ['PlatformAuthController.login', true],
        ['PlatformAuthController.logout', true],
        ['PlatformAuthController.me', false],
        ['PlatformAuthController.refresh', true],
        ['PlatformAuditController.list', false],
        ['PlatformFeaturesController.apply', false],
        ['PlatformFeaturesController.get', false],
        ['PlatformFeaturesController.preview', false],
        ['PlatformTenantsController.create', false],
        ['PlatformTenantsController.deactivate', false],
        ['PlatformTenantsController.get', false],
        ['PlatformTenantsController.list', false],
        ['PlatformTenantsController.reactivate', false],
        ['PlatformTenantsController.retryProvisioning', false],
        ['PlatformTenantsController.update', false],
        ['PlatformSubscriptionsController.createPlan', false],
        ['PlatformSubscriptionsController.recordPayment', false],
        ['PlatformSubscriptionsController.reversePayment', false],
        ['PlatformSubscriptionsController.statement', false],
      ].sort(),
    );
  });

  it('holds the operator\'s cookie routes to the portal\'s origins', () => {
    for (const route of all.filter((candidate) => candidate.isPlatform && candidate.isPublic)) {
      expect([route.name, guardsOf(route).includes(TrustedOriginGuard)]).toEqual([route.name, true]);
    }
  });
});

describe('the «مشاهد فقط» (VIEWER) role — the municipality leader’s account', () => {
  const all = routes();
  const viewer = all.filter((route) => route.roles?.includes('VIEWER'));

  it('finds the routes to check', () => {
    expect(viewer.length).toBeGreaterThan(20);
  });

  it('is admitted to no write — and to no role-less route that writes', () => {
    const writes = viewer.filter((route) => route.method !== RequestMethod.GET).map((route) => route.name);
    expect(writes).toEqual([]);
    /*
      A role-less route admits VIEWER too. Every one that writes is a reviewed
      self-service route that refuses staff or touches only the caller's own
      account — which is what the self-service list above pins.
    */
  });

  it('is admitted to no GET that changes something, the register export first', () => {
    expect(viewer.filter((route) => SIDE_EFFECT_GETS.includes(route.name)).map((route) => route.name)).toEqual([]);
  });

  it('reads the dashboard, the reports, the register and its citizens, the census, cases and fees', () => {
    const names = new Set(viewer.map((route) => route.name));
    for (const name of [
      'DashboardController.counters',
      'DashboardController.analytics',
      'HeatmapController.read',
      'CitizenController.list',
      'CitizenController.getById',
      'CitizenController.reviewQueue',
      'BuildingsController.list',
      'BuildingsController.unsurveyedUnits',
      'BuildingsController.reinspections',
      'BuildingsController.vacanciesToConfirm',
      'CasesController.list',
      'CasesController.summary',
      'FeesController.summary',
    ]) {
      expect(names).toContain(name);
    }
  });

  it('is not admitted to the audit trail, staff, quality decisions, settings or identity documents', () => {
    const forbidden = viewer.filter((route) =>
      /^(AuditController|StaffController|QualityController|TenantController|DocumentController|CorrectionsController|CadastreController|FeeExemptionsController)\./.test(
        route.name,
      ),
    );
    // The one deliberate exception: `GET tenant/admin-config` gives the municipality's own name and branding, the
    // admin path and which features are on, which the navigation hides its rows by, so every staff role reads it
    // (docs/platform-admin-plan.md §8.4). It edits nothing: «settings» above means changing them.
    expect(forbidden.map((route) => route.name)).toEqual(['TenantController.getAdminConfig']);
  });
});

/*
  The ids the fee routes take from their path. Each reaches the ledger only
  once it parses as a UUID — a malformed one becomes a raw database error, a
  500 and a Sentry event. Every one is checked here, found from the
  controller's own metadata rather than from a list, so a fee route added
  tomorrow is covered the day it is written. «عكس الوصل»'s two are also checked
  by name: the receipts of one bill, and reversing one of them. Who may reverse
  is pinned with the other fee routes that move treasury money, below
  (`FeesController.reverseTransaction`).

  Eight of them took their id raw on `develop`. They carry PR #120's own line
  for each (its B9), word for word, so the two branches agree on every one
  (docs/finance.md §14, review of PR #113).

  Nest takes a pipe as an instance (`new ParseUUIDPipe()`, the house form) or
  as the class itself (`ParseUUIDPipe`, which it instantiates); both validate,
  so both pass here.
*/
describe('the ids the fee routes take from their path', () => {
  type RouteArg = { data?: unknown; pipes?: unknown[] };
  const argsOf = (controller: object, method: string): Array<[string, RouteArg]> =>
    Object.entries((Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, method) ?? {}) as Record<string, RouteArg>);
  const pipesOn = (controller: object, method: string, param: string): unknown[] =>
    argsOf(controller, method).find(([, arg]) => arg.data === param)?.[1].pipes ?? [];
  const checksUuid = (pipes: unknown[]): boolean =>
    pipes.some((pipe) => pipe === ParseUUIDPipe || pipe instanceof ParseUUIDPipe);

  /** Every path parameter of a FeesController route that names an id (`id`, or a name ending in `Id`). */
  const feeIds = Object.getOwnPropertyNames(FeesController.prototype)
    .filter((method) => {
      const handler: unknown = Object.getOwnPropertyDescriptor(FeesController.prototype, method)?.value;
      return typeof handler === 'function' && Reflect.getMetadata(METHOD_METADATA, handler) !== undefined;
    })
    .flatMap((method) =>
      argsOf(FeesController, method)
        .filter(([key, arg]) => key.startsWith(`${RouteParamtypes.PARAM}:`) && /^(id|\w+Id)$/.test(String(arg.data)))
        .map(([, arg]) => ({ name: `FeesController.${method}(${String(arg.data)})`, checked: checksUuid(arg.pipes ?? []) })),
    );

  it('finds them, so the checks below are about something', () => {
    expect(feeIds.length).toBeGreaterThanOrEqual(11);
    // A staff route, a citizen's own route whose id follows `tenantSlug`, and an id not named `id`.
    expect(feeIds.map((id) => id.name)).toEqual(
      expect.arrayContaining([
        'FeesController.getPayment(id)',
        'FeesController.whishCheckout(id)',
        'FeesController.reverseTransaction(transactionId)',
      ]),
    );
  });

  it.each([
    ['transactions', 'id'],
    ['reverseTransaction', 'transactionId'],
  ])('checks the %s id (%s) is a UUID', (method, param) => {
    expect(checksUuid(pipesOn(FeesController, method, param))).toBe(true);
  });

  it('checks every id a fee route takes from its path is a UUID', () => {
    expect(feeIds.filter((id) => !id.checked).map((id) => id.name)).toEqual([]);
  });

  it('counts the pipe in either form Nest takes, and an id without it as unchecked', () => {
    class Probe {
      instance(@Param('id', new ParseUUIDPipe()) id: string) {
        return id;
      }
      asClass(@Param('id', ParseUUIDPipe) id: string) {
        return id;
      }
      unchecked(@Param('id') id: string) {
        return id;
      }
    }
    expect(['instance', 'asClass', 'unchecked'].map((method) => checksUuid(pipesOn(Probe, method, 'id')))).toEqual([
      true,
      true,
      false,
    ]);
  });
});

/*
  The treasury's permission table (docs/finance.md §9), pinned route by route.
  A role list is the whole control on these handlers — the services trust the
  guard — so widening one must be a decision someone makes here, on purpose,
  not a side effect of an edit to a decorator.
*/
describe('the treasury routes (docs/finance.md §9)', () => {
  const READ = ['ACCOUNTANT', 'AUDITOR', 'SUPER_ADMIN', 'VIEWER'];
  const WORK = ['ACCOUNTANT', 'SUPER_ADMIN'];
  const ADMIN = ['SUPER_ADMIN'];
  // Who clears a flagged exchange (§6.3): the auditor and the manager, never the accountant who booked it.
  const REVIEW = ['AUDITOR', 'SUPER_ADMIN'];
  const ALL_BUT_VIEWER = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN'];
  const expected: Record<string, string[]> = {
    'TreasuryController.overview': READ,
    'TreasuryController.statement': READ,
    'TreasuryController.activate': ADMIN,
    // «إضافة حساب» (§6.4): a wallet is opened by the manager alone.
    'TreasuryController.createAccount': ADMIN,
    // «الإيرادات والنفقات» (§4.6): both voucher registers in one, read by exactly their readers.
    'TreasuryController.movements': READ,
    'ExpensesController.categories': READ,
    'ExpensesController.createCategory': ADMIN,
    'ExpensesController.updateCategory': ADMIN,
    'ExpensesController.list': READ,
    'ExpensesController.get': READ,
    'ExpensesController.record': WORK,
    'ExpensesController.recordSalary': WORK,
    'ExpensesController.requests': READ,
    'ExpensesController.requestPayment': WORK,
    'ExpensesController.orderRequest': ADMIN,
    'ExpensesController.rejectRequest': ADMIN,
    'ExpensesController.withdrawRequest': WORK,
    'ExpensesController.regularize': ADMIN,
    'ExpensesController.void': ADMIN,
    'IncomeController.categories': READ,
    'IncomeController.createCategory': ADMIN,
    'IncomeController.updateCategory': ADMIN,
    'IncomeController.list': READ,
    'IncomeController.record': WORK,
    'IncomeController.get': READ,
    'IncomeController.void': ADMIN,
    'TransfersController.custody': READ,
    'TransfersController.myRound': ALL_BUT_VIEWER,
    'TransfersController.collections': READ,
    'TransfersController.list': READ,
    'TransfersController.receiveCustody': WORK,
    'TransfersController.void': ADMIN,
    // Stage 4 (§6): an internal transfer or an exchange is work; its slip is read; its review is the auditor's.
    'TransfersController.create': WORK,
    'TransfersController.get': READ,
    'TransfersController.review': REVIEW,
    // Stage 5 (§7): the sheet, the history and the report are read; counting and closing are work;
    // reopening a closed day is the manager's alone.
    'TreasuryClosingController.sheet': READ,
    'TreasuryClosingController.history': READ,
    'TreasuryClosingController.daily': READ,
    'TreasuryClosingController.record': WORK,
    'TreasuryClosingController.close': WORK,
    'TreasuryClosingController.reopen': ADMIN,
    // «صرف عمولة» (§5.6): a «PV-» voucher and a ledger debit once live. Paid like a salary (D9):
    // the accountant's on the urgent path, waiting for the manager's order.
    'StaffController.recordPayout': WORK,
    /*
      The fee routes that post wallet entries once the treasury is live (§3.3, §3.4): a counter
      or collector payment credits a safe or a custody wallet (`settleInPerson`), confirming a
      Whish transfer credits the Whish wallet (`review`), and reversing a receipt takes the money
      back out (`reverseTransaction`). Their lists are the fee sets the screens read
      (`FEE_ISSUE_ROLES`, `FEE_SETTLE_ROLES`, `FEE_ADMIN_ROLES`, `PAYMENT_REVERSE_ROLES`), pinned here
      so that widening one — an administrative officer at the counter — fails CI rather than passing
      unseen.
    */
    'FeesController.settle': ['ACCOUNTANT', 'COLLECTOR', 'SUPER_ADMIN'],
    'FeesController.review': WORK,
    'FeesController.reverseTransaction': ADMIN,
    // «صرف رصيد دائن» (BF-74): a «PV-» voucher paying a credit out in cash, the manager's order.
    'FeesController.refundCredit': ADMIN,
    // Whish's own callback: no session and no role — `@Public()`, checked by the HMAC over its body.
    'FeesController.whishCallback': [],
  };
  /*
    Every treasury controller by name: a new one is added here, or its handlers are pinned by
    nothing. And, by name, each handler elsewhere that moves treasury money; the bulk settlement's
    two are pinned in their own block below.
  */
  const MONEY_HANDLERS_ELSEWHERE = [
    'StaffController.recordPayout',
    'FeesController.settle',
    'FeesController.review',
    'FeesController.reverseTransaction',
    'FeesController.whishCallback',
    'FeesController.refundCredit',
  ];
  const treasury = routes().filter(
    (route) =>
      /^(Treasury|TreasuryClosing|Expenses|Income|Transfers)Controller\./.test(route.name) ||
      MONEY_HANDLERS_ELSEWHERE.includes(route.name),
  );

  it('knows every treasury handler, and no other', () => {
    expect(treasury.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = treasury.find((candidate) => candidate.name === name);
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('lets no one but the manager order, refuse, regularise, cancel, reopen a closed day or open a wallet', () => {
    // `void` covers an expense, an income voucher and a transfer alike.
    const managerOnly = ['orderRequest', 'rejectRequest', 'regularize', 'void', 'activate', 'reopen', 'createAccount'];
    const wider = treasury.filter(
      (route) => managerOnly.includes(route.name.split('.')[1]) && (route.roles ?? []).some((role) => role !== 'SUPER_ADMIN'),
    );
    expect(wider.map((route) => route.name)).toEqual([]);
  });

  it('never lets the accountant, who books an exchange, clear its review', () => {
    const route = treasury.find((candidate) => candidate.name === 'TransfersController.review');
    expect(route?.roles ?? []).not.toContain('ACCOUNTANT');
  });
});

/*
  «تسديد الفواتير المحددة» (docs/finance.md §3.7), pinned as the treasury's
  routes are: it moves money for up to fifty bills in one press, and the role
  list is the whole control on who may press it. A collector settles the same
  bills one at a time; widening this is a decision, not an edit.
*/
describe('the bulk settlement routes (docs/finance.md §3.7)', () => {
  const expected: Record<string, string[]> = {
    'FeesController.bulkSettle': ['ACCOUNTANT', 'SUPER_ADMIN'],
    'FeesController.settlement': ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'SUPER_ADMIN', 'VIEWER'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('serves the settle as a POST and the reprint as a GET', () => {
    const settle = all.find((route) => route.name === 'FeesController.bulkSettle');
    const reprint = all.find((route) => route.name === 'FeesController.settlement');
    expect([settle?.method, settle?.path]).toEqual([RequestMethod.POST, 'payments/bulk-settle']);
    expect([reprint?.method, reprint?.path]).toEqual([RequestMethod.GET, 'settlements/:id']);
  });
});

/*
  Who raises a bill — issues a fee notice, or charges one citizen — is the manager and the
  accountant (decided 2026-10-12). A collector collects: it settles bills
  (`FeesController.settle`, pinned with the treasury routes above) and raises none. Widening
  either route back is a decision made here, not an edit to a role set.
*/
/*
  Municipal requests (docs/municipal-requests-plan.md; open decisions §20). The papers are
  identity copies, so «مشاهد فقط» reads none of it (D6). Raising a request's fee is wider than
  `FEE_ISSUE_ROLES` by the administrative officer, because the amount is the manager's list's,
  never typed by whoever raises it; taking the money is still `FEE_SETTLE_ROLES`.
*/
describe('the municipal request routes', () => {
  const READ = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'SUPER_ADMIN'];
  const HANDLE = ['ADMINISTRATIVE_OFFICER', 'SUPER_ADMIN'];
  const expected: Record<string, string[]> = {
    'CitizenRequestsController.queue': READ,
    'CitizenRequestsController.get': READ,
    'CitizenRequestsController.attachmentUrl': READ,
    'CitizenRequestsController.submit': HANDLE,
    'CitizenRequestsController.forms': HANDLE,
    'CitizenRequestsController.prefill': HANDLE,
    'CitizenRequestsController.approve': HANDLE,
    'CitizenRequestsController.reject': HANDLE,
    'CitizenRequestsController.complete': HANDLE,
    'CitizenRequestsController.cancel': HANDLE,
    'CitizenRequestsController.upload': HANDLE,
    'CitizenRequestsController.bill': ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('reads «mine» and «forms» as paths, not as ids', () => {
    const paths = all.filter((route) => route.name.startsWith('CitizenRequestsController.')).map((route) => route.path);
    expect(paths.indexOf('mine')).toBeLessThan(paths.indexOf(':id'));
    expect(paths.indexOf('forms')).toBeLessThan(paths.indexOf(':id'));
    expect(paths.indexOf('mine/forms')).toBeLessThan(paths.indexOf('mine/:id'));
  });
});

/*
  «نماذج الإفادات» (migrations 0120 and 0121, open decisions §29 F5). The forms are read by the staff who read
  requests (the answers on a request are theirs to see) and built by the manager alone. A form is deleted only while
  nothing was filed on it, so DELETE exists and is the manager's too; a citizen never reaches these routes.
*/
describe('the request form routes', () => {
  const READ = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'SUPER_ADMIN'];
  const MANAGER = ['SUPER_ADMIN'];
  const expected: Record<string, { method: RequestMethod; path: string; roles: string[] }> = {
    'RequestFormsController.list': { method: RequestMethod.GET, path: '/', roles: READ },
    'RequestFormsController.get': { method: RequestMethod.GET, path: ':id', roles: READ },
    'RequestFormsController.create': { method: RequestMethod.POST, path: '/', roles: MANAGER },
    'RequestFormsController.update': { method: RequestMethod.PUT, path: ':id', roles: MANAGER },
    'RequestFormsController.startDraft': { method: RequestMethod.POST, path: ':id/draft', roles: MANAGER },
    'RequestFormsController.saveDraft': { method: RequestMethod.PUT, path: ':id/draft', roles: MANAGER },
    'RequestFormsController.publish': { method: RequestMethod.POST, path: ':id/publish', roles: MANAGER },
    'RequestFormsController.enable': { method: RequestMethod.POST, path: ':id/enable', roles: MANAGER },
    'RequestFormsController.disable': { method: RequestMethod.POST, path: ':id/disable', roles: MANAGER },
    'RequestFormsController.archive': { method: RequestMethod.POST, path: ':id/archive', roles: MANAGER },
    'RequestFormsController.remove': { method: RequestMethod.DELETE, path: ':id', roles: MANAGER },
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles, on its method and path', (name, want) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...want.roles].sort());
    expect(route?.method).toBe(want.method);
    expect(route?.path).toBe(want.path);
  });

  it('knows every request form handler', () => {
    const handlers = all.filter((route) => route.name.startsWith('RequestFormsController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
  });
});

/*
  «قائمة الإعفاء من الرسوم» (migration 0104; decision 3 of 2026-11-16). Every
  read names the people on the units, so it is the manager, the administrative
  officer, the accountant and the auditor — never the collector, the field
  inspector or «مشاهد فقط», whose search must not reach a citizen's رقم مرجعي
  either. Granting and lifting stay the manager's.
*/
describe('the fee whitelist routes', () => {
  const READ = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'SUPER_ADMIN'];
  const expected: Record<string, string[]> = {
    'FeeExemptionsController.list': READ,
    'FeeExemptionsController.unitByReference': READ,
    'FeeExemptionsController.unit': READ,
    'FeeExemptionsController.citizenUnits': READ,
    'BuildingsController.setFeeExemption': ['SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every whitelist handler, and no other', () => {
    expect(all.filter((route) => route.name.startsWith('FeeExemptionsController.')).map((route) => route.name).sort()).toEqual(
      Object.keys(expected).filter((name) => name.startsWith('FeeExemptionsController.')).sort(),
    );
  });

  it('reads «units» as a path before a unit id', () => {
    const paths = all.filter((route) => route.name.startsWith('FeeExemptionsController.')).map((route) => route.path);
    expect(paths.indexOf('units')).toBeLessThan(paths.indexOf('units/:unitId'));
  });
});

/*
  «أنواع المباني» (migration 0106). Read by every staff role — the building
  wizard, the map and the census, and an inspector's offline store — and
  written by the manager alone. There is no delete: a type is switched off.
*/
describe('the building type routes', () => {
  const EVERY = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, string[]> = {
    'BuildingTypesController.list': EVERY,
    'BuildingTypesController.create': ['SUPER_ADMIN'],
    'BuildingTypesController.update': ['SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every building type handler, and deletes none', () => {
    const handlers = all.filter((route) => route.name.startsWith('BuildingTypesController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
    expect(handlers.some((route) => route.method === RequestMethod.DELETE)).toBe(false);
  });
});

/*
  «أنواع الوحدات» (migration 0109). The same shape as the building types: read by
  every staff role — the matrix, the building editor and an inspector's offline
  store — and written by the manager alone. There is no delete: a type is
  switched off.
*/
describe('the unit type routes', () => {
  const EVERY = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, string[]> = {
    'UnitTypesController.list': EVERY,
    'UnitTypesController.create': ['SUPER_ADMIN'],
    'UnitTypesController.update': ['SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every unit type handler, and deletes none', () => {
    const handlers = all.filter((route) => route.name.startsWith('UnitTypesController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
    expect(handlers.some((route) => route.method === RequestMethod.DELETE)).toBe(false);
  });
});

/*
  «أنواع الرسوم» (migration 0127, BF-28). The same shape again: read by every staff
  role — the notice wizard offers the active types — and written by the manager
  alone. There is no delete: a type is switched off, and the notices' key to it is
  RESTRICT.
*/
describe('the fee type routes', () => {
  const EVERY = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, string[]> = {
    'FeeTypesController.list': EVERY,
    'FeeTypesController.create': ['SUPER_ADMIN'],
    'FeeTypesController.update': ['SUPER_ADMIN'],
    // Money figures (BF-78): the fee screen's readers, not the field inspector.
    'FeeTypesController.revenue': ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'SUPER_ADMIN', 'VIEWER'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every fee type handler, and deletes none', () => {
    const handlers = all.filter((route) => route.name.startsWith('FeeTypesController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
    expect(handlers.some((route) => route.method === RequestMethod.DELETE)).toBe(false);
  });
});

/*
  «العطل الرسمية» (migration 0132, BF-80): the days art. 107's deadline moves past. Read
  by every staff role (a date and a name, nobody's data); added, corrected and deleted by
  the manager alone, as the fee types are kept.
*/
describe('the public holiday routes', () => {
  const EVERY = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, string[]> = {
    'PublicHolidaysController.list': EVERY,
    'PublicHolidaysController.create': ['SUPER_ADMIN'],
    'PublicHolidaysController.update': ['SUPER_ADMIN'],
    'PublicHolidaysController.remove': ['SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every public holiday handler', () => {
    const handlers = all.filter((route) => route.name.startsWith('PublicHolidaysController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
  });
});

/*
  «أنواع المخالفات» (migration 0130, BF-41): the same shape as the fee types. Read by every staff role — the form that
  records a fine offers the active types, and the list names no person — and written by the manager alone. No delete.
*/
describe('the violation type routes', () => {
  const EVERY = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, string[]> = {
    'ViolationTypesController.list': EVERY,
    'ViolationTypesController.create': ['SUPER_ADMIN'],
    'ViolationTypesController.update': ['SUPER_ADMIN'],
  };
  const all = routes();

  it.each(Object.entries(expected))('%s admits exactly its roles', (name, roles) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every violation type handler, and deletes none', () => {
    const handlers = all.filter((route) => route.name.startsWith('ViolationTypesController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
    expect(handlers.some((route) => route.method === RequestMethod.DELETE)).toBe(false);
  });
});

/*
  «غرامات المخالفات» (migration 0130, BF-41; docs/billing-charges-plan.md §7). A clerk who raises a bill (the manager and the
  accountant) records a fine, which owes nothing; **only the manager approves it** — which raises its bill and charge — and
  only the manager cancels it, so approving is pinned by name beside `issue` and `charge`. The register and the queue name
  people: the manager, the administrative officer, the accountant and the auditor read them, and nobody else, «مشاهد فقط» and
  the collector included. No handler deletes a fine.
*/
describe('violation fines: who may call what', () => {
  const all = routes();
  const read = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'SUPER_ADMIN'];
  const record = ['ACCOUNTANT', 'SUPER_ADMIN'];
  const manage = ['SUPER_ADMIN'];
  const expected: Record<string, { method: RequestMethod; path: string; roles: string[] }> = {
    'ViolationFinesController.list': { method: RequestMethod.GET, path: '/', roles: read },
    'ViolationFinesController.summary': { method: RequestMethod.GET, path: 'summary', roles: read },
    'ViolationFinesController.get': { method: RequestMethod.GET, path: ':id', roles: read },
    'ViolationFinesController.record': { method: RequestMethod.POST, path: '/', roles: record },
    'ViolationFinesController.approve': { method: RequestMethod.POST, path: ':id/approve', roles: manage },
    'ViolationFinesController.cancel': { method: RequestMethod.POST, path: ':id/cancel', roles: manage },
  };

  it.each(Object.entries(expected))('%s is %s', (name, { method, path, roles }) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect(route).toMatchObject({ method, path, isPublic: false });
    expect([...(route?.roles ?? [])].sort()).toEqual([...roles].sort());
  });

  it('knows every fine handler, and deletes none', () => {
    const handlers = all.filter((route) => route.name.startsWith('ViolationFinesController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
    expect(handlers.some((route) => route.method === RequestMethod.DELETE)).toBe(false);
  });

  it('declares «summary» before «:id», so the summary is not read as a fine’s id', () => {
    const names = all.filter((route) => route.name.startsWith('ViolationFinesController.')).map((route) => route.path);
    expect(names.indexOf('summary')).toBeLessThan(names.indexOf(':id'));
  });
});

/*
  Old debts («متأخرات سنوات سابقة», docs/old-debts-plan.md §9): the accountant and the
  manager prepare, and only the manager approves, returns, reads the review and sets the
  cutoff. Approving raises bills on citizens' files, so it is pinned by name.
*/
describe('old debts: who may call what', () => {
  const all = routes();
  const prepare = ['ACCOUNTANT', 'SUPER_ADMIN'];
  const approve = ['SUPER_ADMIN'];
  // The finance reports' readers (`TREASURY_READ_ROLES`): the report and a batch's sheet name no citizen.
  const report = ['ACCOUNTANT', 'AUDITOR', 'SUPER_ADMIN', 'VIEWER'];
  const expected: Record<string, { method: RequestMethod; path: string; roles: string[] }> = {
    'ArrearsController.exportTemplate': { method: RequestMethod.POST, path: 'batches/export', roles: prepare },
    'ArrearsController.importLines': { method: RequestMethod.POST, path: 'batches/:batchId/import', roles: prepare },
    'ArrearsController.listBatches': { method: RequestMethod.GET, path: 'batches', roles: prepare },
    'ArrearsController.submit': { method: RequestMethod.POST, path: 'batches/:batchId/submit', roles: prepare },
    'ArrearsController.discard': { method: RequestMethod.POST, path: 'batches/:batchId/discard', roles: prepare },
    'ArrearsController.addLine': { method: RequestMethod.POST, path: 'lines', roles: prepare },
    'ArrearsController.unmatched': { method: RequestMethod.GET, path: 'lines/unmatched', roles: prepare },
    'ArrearsController.link': { method: RequestMethod.POST, path: 'lines/:lineId/link', roles: prepare },
    'ArrearsController.review': { method: RequestMethod.GET, path: 'batches/:batchId/review', roles: approve },
    'ArrearsController.approve': { method: RequestMethod.POST, path: 'batches/:batchId/approve', roles: approve },
    'ArrearsController.returnBatch': { method: RequestMethod.POST, path: 'batches/:batchId/return', roles: approve },
    'ArrearsController.settings': { method: RequestMethod.GET, path: 'settings', roles: approve },
    'ArrearsController.report': { method: RequestMethod.GET, path: 'report', roles: report },
    'ArrearsController.sheet': { method: RequestMethod.GET, path: 'batches/:batchId/sheet', roles: report },
    'ArrearsController.setCutoff': { method: RequestMethod.PUT, path: 'settings/cutoff', roles: approve },
  };

  it.each(Object.entries(expected))('%s', (name, want) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toMatchObject({ method: want.method, path: want.path, isPublic: false });
    expect([...(route?.roles ?? [])].sort()).toEqual([...want.roles].sort());
  });

  it('knows every old-debts handler: a new one is pinned here', () => {
    const handlers = all.filter((route) => route.name.startsWith('ArrearsController.'));
    expect(handlers.map((route) => route.name).sort()).toEqual(Object.keys(expected).sort());
  });
});

/*
  «الشكاوى» on Day3ati: complaints officers only. The role set admits every working
  role (never «مشاهد فقط»), and the account's own switch is asked by
  `ComplaintsOfficerGuard` on every route but `availability`, which answers whether
  the caller is an officer at all. A complaints route without the guard would let
  any working role read residents' reports.
*/
describe('the complaints routes', () => {
  const complaints = routes().filter((route) => route.name.startsWith('Complaints'));
  const OFFICER_ROLES = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN'];
  const guardsOf = (route: Route) => [
    ...((Reflect.getMetadata(GUARDS_METADATA, route.controller) as unknown[] | undefined) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, route.handler) as unknown[] | undefined) ?? []),
  ];

  it('finds them, so the checks below are about something', () => {
    expect(complaints.length).toBeGreaterThan(20);
  });

  it('admits the officer roles on every route, and «مشاهد فقط» on none', () => {
    for (const route of complaints) {
      expect({ name: route.name, roles: [...(route.roles ?? [])].sort() }).toEqual({ name: route.name, roles: OFFICER_ROLES });
    }
  });

  it('asks the account’s switch on every route but availability', () => {
    const unguarded = complaints.filter((route) => !guardsOf(route).includes(ComplaintsOfficerGuard));
    expect(unguarded.map((route) => route.name)).toEqual(['ComplaintsController.isAvailable']);
  });
});

/*
  «الأخبار» on Day3ati: the accounts whose Day3ati role writes News (0124, decided
  2026-12-02). The role set admits every working role (never «مشاهد فقط»), and the
  account's own role is asked by `NewsEditorGuard` on every route but `availability`,
  which answers whether the caller manages News at all. A News route without the
  guard would let any working role write the municipality's News.
*/
describe('the News routes', () => {
  const news = routes().filter((route) => route.name.startsWith('News'));
  const WORKING_ROLES = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN'];
  const guardsOf = (route: Route) => [
    ...((Reflect.getMetadata(GUARDS_METADATA, route.controller) as unknown[] | undefined) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, route.handler) as unknown[] | undefined) ?? []),
  ];

  it('finds them, so the checks below are about something', () => {
    expect(news.length).toBeGreaterThan(15);
  });

  it('admits the working roles on every route, and «مشاهد فقط» on none', () => {
    for (const route of news) {
      expect({ name: route.name, roles: [...(route.roles ?? [])].sort() }).toEqual({ name: route.name, roles: WORKING_ROLES });
    }
  });

  it('asks the account’s Day3ati role on every route but availability', () => {
    const unguarded = news.filter((route) => !guardsOf(route).includes(NewsEditorGuard));
    expect(unguarded.map((route) => route.name)).toEqual(['NewsController.isAvailable']);
  });
});

/*
  The residents' app's Home content (MECH Sprint 6): the accounts whose Day3ati role holds `community.manage`,
  asked by `HomeContentEditorGuard` on every route but `availability`. A route without the guard would let any
  working role write what the whole village reads.
*/
describe('the Home content routes', () => {
  const content = routes().filter((route) => route.name.startsWith('HomeContent'));

  it('are the three lists, each read, added to, edited and deleted from, plus closing a poll and availability', () => {
    expect(content).toHaveLength(14);
  });

  it('admit the working roles, and «مشاهد فقط» never', () => {
    const working = ['ACCOUNTANT', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'COLLECTOR', 'FIELD_INSPECTOR', 'SUPER_ADMIN'];
    for (const route of content) {
      expect({ name: route.name, roles: [...(route.roles ?? [])].sort() }).toEqual({ name: route.name, roles: working });
    }
  });

  it('ask the account’s Day3ati role on every route but availability', () => {
    const unguarded = content.filter(
      (route) => !((Reflect.getMetadata(GUARDS_METADATA, route.handler) as unknown[]) ?? []).includes(HomeContentEditorGuard),
    );
    expect(unguarded.map((route) => route.name)).toEqual(['HomeContentController.isAvailable']);
  });
});

describe('the Day3ati role list for the staff form', () => {
  it('is the administrator’s, read only', () => {
    const route = routes().find((candidate) => candidate.name === 'StaffController.day3atiRolesList');
    expect(route).toMatchObject({ method: RequestMethod.GET, path: 'day3ati-roles', isPublic: false });
    expect(route?.roles).toEqual(['SUPER_ADMIN']);
  });
});

describe('the routes that raise a bill', () => {
  const all = routes();

  it.each(['FeesController.issue', 'FeesController.charge'])('%s admits the manager and the accountant only', (name) => {
    const route = all.find((candidate) => candidate.name === name);
    expect(route).toBeDefined();
    expect([...(route?.roles ?? [])].sort()).toEqual(['ACCOUNTANT', 'SUPER_ADMIN']);
  });

  it('lets only the manager withdraw a notice’s bills, as he alone cancels one bill', () => {
    const batch = all.find((candidate) => candidate.name === 'FeesController.cancelNotice');
    const one = all.find((candidate) => candidate.name === 'FeesController.cancelBill');
    expect(batch).toMatchObject({ method: RequestMethod.POST, path: 'notices/:id/cancel', isPublic: false });
    expect([...(batch?.roles ?? [])].sort()).toEqual([...(one?.roles ?? [])].sort());
    expect(batch?.roles).toEqual(['SUPER_ADMIN']);
  });

  it('lets only the manager write off what is left on a bill («شطب», 0107)', () => {
    const writeOff = all.find((candidate) => candidate.name === 'FeesController.writeOffBill');
    expect(writeOff).toMatchObject({ method: RequestMethod.POST, path: 'payments/:id/write-off', isPublic: false });
    expect(writeOff?.roles).toEqual(['SUPER_ADMIN']);
  });

  it('lets only those who write off a bill write off one of its charges (BF-13)', () => {
    const bill = all.find((candidate) => candidate.name === 'FeesController.writeOffBill');
    const charge = all.find((candidate) => candidate.name === 'FeesController.writeOffCharge');
    expect(charge).toMatchObject({ method: RequestMethod.POST, path: 'charges/:chargeId/write-off', isPublic: false });
    expect(charge?.roles).toEqual(bill?.roles);
  });

  it('lets only the manager lower a charge into a credit, and the counter use one (BF-74)', () => {
    const lower = all.find((candidate) => candidate.name === 'FeesController.lowerCharge');
    const apply = all.find((candidate) => candidate.name === 'FeesController.applyCredit');
    const settle = all.find((candidate) => candidate.name === 'FeesController.settle');
    expect(lower).toMatchObject({ method: RequestMethod.POST, path: 'charges/:chargeId/lower', isPublic: false });
    expect(lower?.roles).toEqual(['SUPER_ADMIN']);
    expect(apply).toMatchObject({ method: RequestMethod.POST, path: 'payments/:id/apply-credit', isPublic: false });
    expect([...(apply?.roles ?? [])].sort()).toEqual([...(settle?.roles ?? [])].sort());
  });

  it('shows a notice’s periods before the cancel to the same roles as the cancel itself (D12)', () => {
    const periods = all.find((candidate) => candidate.name === 'FeesController.noticePeriods');
    const batch = all.find((candidate) => candidate.name === 'FeesController.cancelNotice');
    expect(periods).toMatchObject({ method: RequestMethod.GET, path: 'notices/:id/periods', isPublic: false });
    expect([...(periods?.roles ?? [])].sort()).toEqual([...(batch?.roles ?? [])].sort());
  });

  it('lets only those who may issue a notice preview it: it reads what an issue reads, names included', () => {
    const preview = all.find((candidate) => candidate.name === 'FeesController.previewNotice');
    const issue = all.find((candidate) => candidate.name === 'FeesController.issue');
    expect(preview).toMatchObject({ method: RequestMethod.POST, path: 'notices/preview', isPublic: false });
    expect([...(preview?.roles ?? [])].sort()).toEqual([...(issue?.roles ?? [])].sort());
  });

  it('lets the units one person holds be read by the roles that may issue a fee to him: it is his file as billing reads it (BF-32)', () => {
    const issue = all.find((candidate) => candidate.name === 'FeesController.issue');
    const units = all.find((candidate) => candidate.name === 'FeesController.citizenUnits');
    expect(units).toMatchObject({ method: RequestMethod.GET, path: 'citizens/:citizenId/units', isPublic: false });
    expect([...(units?.roles ?? [])].sort()).toEqual([...(issue?.roles ?? [])].sort());
  });

  it('lets the preview’s list of payers and one payer’s charges be read by the same roles as the preview: they name citizens (BF-33)', () => {
    const preview = all.find((candidate) => candidate.name === 'FeesController.previewNotice');
    const payers = all.find((candidate) => candidate.name === 'FeesController.previewPayers');
    const charges = all.find((candidate) => candidate.name === 'FeesController.previewPayerCharges');
    expect(payers).toMatchObject({ method: RequestMethod.POST, path: 'notices/preview/payers', isPublic: false });
    expect(charges).toMatchObject({ method: RequestMethod.POST, path: 'notices/preview/payers/:citizenId', isPublic: false });
    expect([...(payers?.roles ?? [])].sort()).toEqual([...(preview?.roles ?? [])].sort());
    expect([...(charges?.roles ?? [])].sort()).toEqual([...(preview?.roles ?? [])].sort());
    // BF-33a: the export is the page's twin, and is declared before ':citizenId', which would otherwise take 'export'.
    const exported = all.find((candidate) => candidate.name === 'FeesController.previewPayersExport');
    expect(exported).toMatchObject({ method: RequestMethod.POST, path: 'notices/preview/payers/export', isPublic: false });
    expect([...(exported?.roles ?? [])].sort()).toEqual([...(preview?.roles ?? [])].sort());
    expect(all.indexOf(exported!)).toBeLessThan(all.indexOf(charges!));
    const leftOut = all.find((candidate) => candidate.name === 'FeesController.previewLeftOut');
    expect(leftOut).toMatchObject({ method: RequestMethod.POST, path: 'notices/preview/left-out', isPublic: false });
    expect([...(leftOut?.roles ?? [])].sort()).toEqual([...(preview?.roles ?? [])].sort());
    // «مشاهد فقط» reads no preview: a list of names is more than a count.
    expect(payers?.roles).not.toContain('VIEWER');
    expect(charges?.roles).not.toContain('VIEWER');
  });
});

/*
  Every id any route takes from its path goes through `UuidPipe` (task S11 of
  the 2026-11-14 security audit, N-7): validated, so a bad id is a 400 rather
  than a 500 and a Sentry event, and lower-cased, so the self-guards and lock
  keys behind it compare one spelling. And no handler reads its municipality
  from the path: `@CurrentTenant()` is the row TenantMiddleware resolved.
*/
describe('the path parameters of every route (S11)', () => {
  type RouteArg = { data?: unknown; pipes?: unknown[] };
  /** Path parameters that are not ids, each reviewed: a cadastre number, a request type's key, an asset's file name. */
  const NOT_IDS = ['propertyNumber', 'type', 'assetName'];
  const isId = (name: string) => /^(id|\w+Id)$/.test(name);
  const isUuidPipe = (pipe: unknown) => pipe === UuidPipe || pipe instanceof UuidPipe;

  const all = discoverRoutes();
  const pathArgs = all.flatMap((route) => {
    const method = route.name.split('.')[1]!;
    const args = Object.entries(
      (Reflect.getMetadata(ROUTE_ARGS_METADATA, route.controller, method) ?? {}) as Record<string, RouteArg>,
    );
    return args
      .filter(([key]) => key.startsWith(`${RouteParamtypes.PARAM}:`))
      .map(([, arg]) => ({ route: route.name, param: String(arg.data), pipes: arg.pipes ?? [] }));
  });

  it('finds them, so the checks below are about something', () => {
    expect(pathArgs.filter((arg) => isId(arg.param)).length).toBeGreaterThan(100);
  });

  it('puts every path id through UuidPipe', () => {
    expect(
      pathArgs.filter((arg) => isId(arg.param) && !arg.pipes.some(isUuidPipe)).map((arg) => `${arg.route}(${arg.param})`),
    ).toEqual([]);
  });

  it('reads the municipality from the resolved request, never from the path', () => {
    expect(pathArgs.filter((arg) => arg.param === 'tenantSlug').map((arg) => arg.route)).toEqual([]);
  });

  it('bounds every property number in a path with a schema, as a path id is bounded by its pipe (SEC-06)', () => {
    const numbers = pathArgs.filter((arg) => arg.param === 'propertyNumber');
    expect(numbers.map((arg) => arg.route).sort()).toEqual([
      'CitizenController.parcelRoster',
      'RegistrationController.checkPropertyNumber',
    ]);
    expect(
      numbers.filter((arg) => !arg.pipes.some((pipe) => pipe instanceof ZodValidationPipe)).map((arg) => arg.route),
    ).toEqual([]);
  });

  it('names every path parameter as an id, or lists it here as reviewed', () => {
    const names = new Set(
      all.flatMap((route) => `${route.controllerPath}/${route.path}`.match(/:(\w+)/g) ?? []).map((name) => name.slice(1)),
    );
    expect([...names].filter((name) => name !== 'tenantSlug' && !isId(name) && !NOT_IDS.includes(name))).toEqual([]);
  });

  it('lower-cases a valid id and refuses an invalid one', async () => {
    const pipe = new UuidPipe();
    await expect(pipe.transform('3F2A0000-0000-4000-8000-00000000ABCD', { type: 'param' })).resolves.toBe(
      '3f2a0000-0000-4000-8000-00000000abcd',
    );
    await expect(pipe.transform('not-an-id', { type: 'param' })).rejects.toThrow();
    await expect(new UuidPipe({ optional: true }).transform(undefined as never, { type: 'query' })).resolves.toBeUndefined();
  });
});

/*
  Every body any route reads goes through a `ZodValidationPipe` with a shared
  schema (non-negotiable 6; audit SEC-03): read raw — `@Body()` or
  `@Body('field')` — a body that is not the shape reaches a service, or the
  database, as whatever was sent, and a malformed one is a 500 and a Sentry
  event rather than the 400 it is.
*/
describe('the bodies of every route (SEC-03)', () => {
  type RouteArg = { data?: unknown; pipes?: unknown[] };
  const all = discoverRoutes();
  const bodies = all.flatMap((route) => {
    const method = route.name.split('.')[1]!;
    const args = Object.entries(
      (Reflect.getMetadata(ROUTE_ARGS_METADATA, route.controller, method) ?? {}) as Record<string, RouteArg>,
    );
    return args
      .filter(([key]) => key.startsWith(`${RouteParamtypes.BODY}:`))
      .map(([, arg]) => ({ route: route.name, field: arg.data, pipes: arg.pipes ?? [] }));
  });

  it('finds them, so the check below is about something', () => {
    expect(bodies.length).toBeGreaterThan(100);
    expect(bodies.map((body) => body.route)).toEqual(
      expect.arrayContaining([
        'CitizenLandlordLinksController.confirmLandlordLink',
        'CitizenLandlordLinksController.dismissLandlordLink',
        'CitizenLandlordLinksController.restoreLandlordLink',
        'AuthController.sendResetPasswordEmail',
      ]),
    );
  });

  it('validates every body whole, through a ZodValidationPipe', () => {
    expect(
      bodies
        .filter((body) => body.field !== undefined || !body.pipes.some((pipe) => pipe instanceof ZodValidationPipe))
        .map((body) => (body.field === undefined ? body.route : `${body.route}(${String(body.field)})`)),
    ).toEqual([]);
  });
});

/*
  Every public route says how fast a stranger may call it (audit SEC-07): a
  `@Throttle` of its own (`DEFAULT_THROTTLE` when the default is the bar,
  stated), or a `@SkipThrottle()` with its reason beside it. A route with
  neither rode the default because nobody had looked, and a public route is the
  one a stranger reaches without a session.
*/
describe('the throttle decision of every public route (SEC-07)', () => {
  /** What `@Throttle` and `@SkipThrottle` write for the `default` throttler (pinned below). */
  const LIMIT = 'THROTTLER:LIMITdefault';
  const SKIP = 'THROTTLER:SKIPdefault';
  const decided = (target: object): boolean =>
    Reflect.getMetadata(LIMIT, target) !== undefined || Reflect.getMetadata(SKIP, target) === true;

  const publicRoutes = routes().filter((route) => route.isPublic);

  it('finds them, so the check below is about something', () => {
    expect(publicRoutes.length).toBeGreaterThan(10);
    expect(publicRoutes.map((route) => route.name)).toEqual(
      expect.arrayContaining([
        'HealthController.health',
        'TenantController.getPublicConfig',
        'RegistrationController.checkPropertyNumber',
        'FeesController.whishCallback',
        'AuthController.loginStaff',
      ]),
    );
  });

  it('gives each a @Throttle or a @SkipThrottle, on the handler or its class', () => {
    expect(
      publicRoutes.filter((route) => !decided(route.handler) && !decided(route.controller)).map((route) => route.name),
    ).toEqual([]);
  });

  it('reads the decorators as they write, and a route with neither as undecided', () => {
    class Probe {
      @Throttle({ default: { limit: 1, ttl: 1000 } })
      limited() {
        return 1;
      }
      @SkipThrottle()
      skipped() {
        return 1;
      }
      undecided() {
        return 1;
      }
    }
    expect([Probe.prototype.limited, Probe.prototype.skipped, Probe.prototype.undecided].map(decided)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

/**
 * The feature each tenant route belongs to (docs/platform-admin-plan.md §5.2, §10.1).
 * `FeatureGuard` fails a tenant route that declares nothing as disabled, so a
 * forgotten decorator would take a route away from every municipality: the rule is held
 * here, over every controller on disk, the day the decorator is written.
 */
describe('the feature each route belongs to', () => {
  const all = routes();
  const underTenant = (route: Route) => route.controllerPath.startsWith('t/:tenantSlug');

  /** The rule, as a function, so it can be shown failing on a route that breaks it. */
  const problems = (candidates: Route[]): string[] =>
    candidates.flatMap((route) => {
      const { core, keys } = route.feature;
      if (!underTenant(route)) return core || keys ? [`${route.name}: declares a feature outside t/:tenantSlug`] : [];
      if (core && keys) return [`${route.name}: declares both @Feature and @CoreFeature`];
      if (!core && !keys) return [`${route.name}: declares no feature`];
      const unknown = (keys ?? []).filter((key) => !(FEATURE_KEYS as readonly string[]).includes(key));
      return unknown.length > 0 ? [`${route.name}: unknown feature ${unknown.join(', ')}`] : [];
    });

  it('has every route under t/:tenantSlug say exactly one of @Feature and @CoreFeature, with keys from the catalogue', () => {
    expect(all.filter(underTenant).length).toBeGreaterThan(150);
    expect(problems(all)).toEqual([]);
  });

  it('is shown failing: on a route with neither, both, a key the catalogue does not know, or a platform one outside t/:tenantSlug', () => {
    const bare = all.find(underTenant)!;
    const keyed = { core: false, keys: ['fees'] };
    expect(problems([{ ...bare, feature: { core: false, keys: undefined } }])).toEqual([`${bare.name}: declares no feature`]);
    expect(problems([{ ...bare, feature: { core: true, keys: ['fees'] } }])).toEqual([`${bare.name}: declares both @Feature and @CoreFeature`]);
    expect(problems([{ ...bare, feature: { core: false, keys: ['billing'] } }])).toEqual([`${bare.name}: unknown feature billing`]);
    expect(problems([{ ...bare, controllerPath: 'platform/tenants', feature: keyed }])).toEqual([`${bare.name}: declares a feature outside t/:tenantSlug`]);
  });

  it('puts every route of a controller on the feature of its module, unless the handler says otherwise', () => {
    // The class-level declaration of each controller, from the table in plan §1.7 / §10.1.
    const expected: Record<string, string> = {
      AuthController: 'core', CitizenController: 'core', RegistrationController: 'core', StaffController: 'core', AuditController: 'core',
      DocumentController: 'core', TenantController: 'core',
      CitizenLandlordLinksController: 'buildings', BuildingsController: 'buildings', BuildingTypesController: 'buildings',
      UnitTypesController: 'buildings', CorrectionsController: 'buildings',
      CadastreController: 'cadastre', ZonesController: 'cadastre',
      FeesController: 'fees', FeeTypesController: 'fees', PublicHolidaysController: 'fees', FeeExemptionsController: 'fees',
      ViolationFinesController: 'fees', ViolationTypesController: 'fees', ArrearsController: 'arrears',
      TreasuryController: 'treasury', TreasuryClosingController: 'treasury', IncomeController: 'treasury',
      ExpensesController: 'treasury', TransfersController: 'treasury',
      CitizenRequestsController: 'requests', RequestFormsController: 'requests',
      CasesController: 'cases', QualityController: 'quality', DashboardController: 'reporting',
      HeatmapController: 'reporting+buildings+cadastre',
      NewsController: 'news_complaints', NewsArticlesController: 'news_complaints', NewsMediaController: 'news_complaints',
      ComplaintsController: 'news_complaints', ComplaintsReportsController: 'news_complaints', ComplaintsSetupController: 'news_complaints',
      HomeContentController: 'news_complaints',
    };
    const label = (route: Route) => (route.feature.core ? 'core' : route.feature.keys!.join('+'));
    const overridden = new Map(
      all
        .filter((route) => underTenant(route) && label(route) !== expected[route.name.split('.')[0]!])
        .map((route) => [route.name, label(route)]),
    );
    // Exactly the routes whose feature is not their controller's (§10.1, "Routes whose feature is not their controller's").
    expect(Object.fromEntries(overridden)).toEqual({
      'FeesController.getSettings': 'core',
      'FeesController.updateSettings': 'core',
      'BuildingsController.setOwnerBilling': 'fees',
      'BuildingsController.setFeeExemption': 'fees',
      'DashboardController.spatial': 'cadastre',
      'DashboardController.buildingPins': 'cadastre',
      'DashboardController.registeredParcels': 'cadastre',
      'DashboardController.exportCsv': 'core',
      'StaffController.day3atiRolesList': 'news_complaints',
      'StaffController.syncDay3ati': 'news_complaints',
      'StaffController.recordPayout': 'treasury',
    });
    expect(Object.keys(expected).sort()).toEqual([...new Set(all.filter(underTenant).map((route) => route.name.split('.')[0]!))].sort());
  });
});
