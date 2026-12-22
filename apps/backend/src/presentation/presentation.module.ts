import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApplicationModule } from '../application/application.module';
import { AuditController } from './controllers/audit.controller';
import { AuthController } from './controllers/auth.controller';
import { CadastreController } from './controllers/cadastre.controller';
import { BuildingsController } from './controllers/buildings.controller';
import { CorrectionsController } from './controllers/corrections.controller';
import { FeeExemptionsController } from './controllers/fee-exemptions.controller';
import { ArrearsController } from './controllers/arrears.controller';
import { BuildingTypesController } from './controllers/building-types.controller';
import { UnitTypesController } from './controllers/unit-types.controller';
import { FeeTypesController } from './controllers/fee-types.controller';
import { PublicHolidaysController } from './controllers/public-holidays.controller';
import { ViolationFinesController } from './controllers/violation-fines.controller';
import { ViolationTypesController } from './controllers/violation-types.controller';
import { NewsArticlesController } from './controllers/news-articles.controller';
import { NewsController } from './controllers/news.controller';
import { NewsMediaController } from './controllers/news-media.controller';
import { ComplaintsController } from './controllers/complaints.controller';
import { HomeContentController } from './controllers/home-content.controller';
import { ComplaintsSetupController } from './controllers/complaints-setup.controller';
import { ComplaintsReportsController } from './controllers/complaints-reports.controller';
import { TreasuryController } from './controllers/treasury.controller';
import { ExpensesController } from './controllers/expenses.controller';
import { IncomeController } from './controllers/income.controller';
import { CitizenRequestsController } from './controllers/citizen-requests.controller';
import { RequestFormsController } from './controllers/request-forms.controller';
import { TransfersController } from './controllers/transfers.controller';
import { TreasuryClosingController } from './controllers/treasury-closing.controller';
import { CasesController } from './controllers/cases.controller';
import { CitizenController } from './controllers/citizen.controller';
import { CitizenLandlordLinksController } from './controllers/citizen-landlord-links.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { HeatmapController } from './controllers/heatmap.controller';
import { DocumentController } from './controllers/document.controller';
import { HealthController } from './controllers/health.controller';
import { RegistrationController } from './controllers/registration.controller';
import { TenantController } from './controllers/tenant.controller';
import { FeesController } from './controllers/fees.controller';
import { StaffController } from './controllers/staff.controller';
import { ZonesController } from './controllers/zones.controller';
import { QualityController } from './controllers/quality.controller';
import { DomainExceptionFilter } from './filters/domain-exception.filter';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { FeatureGuard } from './guards/feature.guard';
import { PlatformAuthController } from './controllers/platform-auth.controller';
import { PlatformTenantsController } from './controllers/platform-tenants.controller';
import { PlatformAuditController } from './controllers/platform-audit.controller';
import { PlatformFeaturesController } from './controllers/platform-features.controller';
import { PlatformSubscriptionsController } from './controllers/platform-subscriptions.controller';
import { RolesGuard } from './guards/roles.guard';
import { ViewerCredentialMaskInterceptor } from './interceptors/viewer-credential-mask.interceptor';
import { CorrelationIdMiddleware } from './middleware/correlation-id.middleware';
import { TenantMiddleware } from './middleware/tenant.middleware';
import { MetricsModule } from './metrics.module';
import { SingleQueryValuePipe } from './pipes/single-query-value.pipe';

@Module({
  imports: [ApplicationModule, MetricsModule],
  controllers: [
    HealthController,
    TenantController,
    AuthController,
    RegistrationController,
    DocumentController,
    AuditController,
    DashboardController,
    HeatmapController,
    // Before `CitizenController`: both are mounted on `citizens`, and its `GET :id` would read `landlord-links` as an id.
    CitizenLandlordLinksController,
    CitizenController,
    CadastreController,
    FeesController,
    StaffController,
    ZonesController,
    CasesController,
    QualityController,
    BuildingsController,
    CorrectionsController,
    FeeExemptionsController,
    ArrearsController,
    BuildingTypesController,
    UnitTypesController,
    FeeTypesController,
    PublicHolidaysController,
    ViolationTypesController,
    ViolationFinesController,
    NewsController,
    NewsArticlesController,
    NewsMediaController,
    HomeContentController,
    ComplaintsController,
    ComplaintsSetupController,
    ComplaintsReportsController,
    TreasuryController,
    ExpensesController,
    IncomeController,
    CitizenRequestsController,
    RequestFormsController,
    TransfersController,
    TreasuryClosingController,
    // The platform operator realm (`/api/v1/platform/…`), outside TenantMiddleware.
    PlatformAuthController,
    PlatformTenantsController,
    PlatformAuditController,
    PlatformFeaturesController,
    PlatformSubscriptionsController,
  ],
  providers: [
    { provide: APP_FILTER, useClass: DomainExceptionFilter },
    /**
     * A named query value is one string or absent (`SingleQueryValuePipe`, task S11):
     * a repeated key arrives as an array, and a handler typed `string` crashed on it.
     */
    { provide: APP_PIPE, useClass: SingleQueryValuePipe },
    /**
     * Rate limit, then authenticate, then authorise — in that order, because
     * guards run in the order they are registered and a flood should be turned
     * away before it costs a token verification or a database round trip.
     *
     * `ThrottlerGuard` had never been registered at all. `ThrottlerModule.forRoot`
     * in AppModule configured it and the `@Throttle` decorators on the login
     * routes set their metadata, but with nothing reading that metadata every
     * limit in this codebase was decorative: staff login, the OTP request that
     * costs the municipality money per SMS, and the رقم مرجعي sign-in could each
     * be called without bound. Verified by calling one of them past its limit
     * and getting six successes out of six.
     *
     * Opting out of auth is explicit (`@Public()`), so a new controller is
     * protected by default — the failure mode of forgetting is a locked door,
     * not an open one.
     */
    // First of all, so a switched-off feature answers as a route that does not exist, with or without a token (plan §5.1).
    { provide: APP_GUARD, useClass: FeatureGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // After JwtAuthGuard, before RolesGuard: a platform route is its, every other route passes it.
    { provide: APP_GUARD, useClass: PlatformAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    /**
     * «مشاهد فقط» reads every citizen's data and never their login
     * credential: each response to a VIEWER token carries the رقم مرجعي
     * masked (`ViewerCredentialMaskInterceptor`).
     */
    { provide: APP_INTERCEPTOR, useClass: ViewerCredentialMaskInterceptor },
  ],
})
export class PresentationModule implements NestModule {
  /**
   * Binds `TenantMiddleware` to every tenant-scoped path, which is what
   * gives the request its municipality-specific Prisma client.
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });

    /**
     * Tenant resolution runs only under `/t/:tenantSlug`. Health checks sit
     * outside it deliberately: they must answer even when the registry is down.
     *
     * The wildcard is Express 4 syntax (`*`, not `*path`): under
     * path-to-regexp 0.1.x a named wildcard is read as `(.*)` followed by the
     * literal text, so `*path` silently matches nothing and every route below
     * runs with no tenant scope at all.
     */
    consumer
      .apply(TenantMiddleware)
      .forRoutes({ path: 't/:tenantSlug/*', method: RequestMethod.ALL });
  }
}
