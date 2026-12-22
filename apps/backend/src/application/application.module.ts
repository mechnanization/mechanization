import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { SESSION_TOKEN_ALGORITHM } from './features/identity/session-token';
import { OtpCleanupJob } from './background-jobs/otp-cleanup.job';
import { LatePenaltyJob } from './background-jobs/late-penalty.job';
import { RecurringBillingJob } from './background-jobs/recurring-billing.job';
import { StaffRefreshTokenCleanupJob } from './background-jobs/staff-refresh-token-cleanup.job';
import { ProvisioningJob } from './background-jobs/provisioning.job';
import { AuditService } from './features/audit/audit.service';
import { CadastreAssetsService } from './features/cadastre/cadastre-assets.service';
import { CadastreImportService } from './features/cadastre/cadastre-import.service';
import { BuildingsService } from './features/buildings/buildings.service';
import { OccupancyWritesService } from './features/buildings/occupancy-writes.service';
import { UnitsService } from './features/buildings/units.service';
import { UnitVisitsService } from './features/buildings/unit-visits.service';
import { CensusSyncService } from './features/buildings/census-sync.service';
import { DamageService } from './features/buildings/damage.service';
import { ParcelCorrectionService } from './features/buildings/parcel-correction.service';
import { OwnerBillingService } from './features/buildings/owner-billing.service';
import { FeeExemptionService } from './features/buildings/fee-exemption.service';
import { ArrearsBatchService } from './features/arrears/arrears-batch.service';
import { ArrearsReportService } from './features/arrears/arrears-report.service';
import { ArrearsService } from './features/arrears/arrears.service';
import { BuildingTypesService } from './features/buildings/building-types.service';
import { UnitTypesService } from './features/buildings/unit-types.service';
import { FeeTypesService } from './features/fees/fee-types.service';
import { PublicHolidaysService } from './features/fees/public-holidays.service';
import { ViolationFinesService } from './features/fees/violation-fines.service';
import { ViolationTypesService } from './features/fees/violation-types.service';
import { UnitCorrectionService } from './features/corrections/unit-correction.service';
import { CasesService } from './features/cases/cases.service';
import { CitizensService } from './features/citizens/citizens.service';
import { CitizenDuplicatesService } from './features/citizens/citizen-duplicates.service';
import { CitizenImportService } from './features/citizens/citizen-import.service';
import { LandlordLinkService } from './features/citizens/landlord-link.service';
import { LandlordUnlinkService } from './features/citizens/landlord-unlink.service';
import { LandlordLinkQueueService } from './features/citizens/landlord-link-queue.service';
import { TenancyService } from './features/citizens/tenancy.service';
import { OwnershipService } from './features/citizens/ownership.service';
import { CitizenMergeService } from './features/citizens/citizen-merge.service';
import { DocumentService } from './features/documents/document.service';
import { IdentityService } from './features/identity/identity.service';
import { OtpService } from './features/identity/otp.service';
import { SessionRevocationService } from './features/identity/session-revocation.service';
import { StaffPresenceService } from './features/identity/staff-presence.service';
import { StaffRefreshTokenService } from './features/identity/staff-refresh-token.service';
import { PlatformAuthService } from './features/platform/platform-auth.service';
import { PlatformRefreshTokenService } from './features/platform/platform-refresh-token.service';
import { PlatformTenantsService } from './features/platform/platform-tenants.service';
import { PlatformAuditService } from './features/platform/platform-audit.service';
import { TenantProvisioningService } from './features/platform/tenant-provisioning.service';
import { PlatformFeaturesService } from './features/platform/platform-features.service';
import { OpenWorkReader } from './features/platform/open-work';
import { PlatformSubscriptionsService } from './features/platform/platform-subscriptions.service';
import { PLATFORM_JWT, createPlatformJwt } from './features/platform/platform-session-token';
import { RegistrationService } from './features/registration/registration.service';
import { CarryForwardService } from './features/citizens/carry-forward.service';
import { DashboardStatsService } from './features/reporting/dashboard-stats/dashboard-stats.service';
import { HeatmapService } from './features/reporting/heatmap/heatmap.service';
import { ReportingService } from './features/reporting/reporting.service';
import { CitizenProfileService } from './features/reporting/citizen-profile.service';
import { TenantService } from './features/tenant/tenant.service';
import { FeesService } from './features/fees/fees.service';
import { FeeNoticesService } from './features/fees/fee-notices.service';
import { RecurringBillingService } from './features/fees/recurring-billing.service';
import { LatePenaltyService } from './features/fees/late-penalty.service';
import { BillLifecycleService } from './features/fees/bill-lifecycle.service';
import { CitizenCreditsService } from './features/fees/citizen-credits.service';
import { WhishCheckoutService } from './features/fees/whish-checkout.service';
import { CorrectionBillsService } from './features/fees/correction-bills.service';
import { ParcelDuesService } from './features/fees/parcel-dues.service';
import { CitizenRequestsService } from './features/citizen-requests/citizen-requests.service';
import { RequestAnswersService } from './features/request-forms/request-answers.service';
import { RequestFormsService } from './features/request-forms/request-forms.service';
import { PaymentLedgerService } from './features/fees/payment-ledger.service';
import { PaymentSettlementService } from './features/fees/payment-settlement.service';
import { TreasuryLedgerService } from './features/treasury/treasury-ledger.service';
import { TreasuryService } from './features/treasury/treasury.service';
import { ExpensesService } from './features/treasury/expenses.service';
import { IncomeService } from './features/treasury/income.service';
import { TreasuryMovementsService } from './features/treasury/treasury-movements.service';
import { TransfersService } from './features/treasury/transfers.service';
import { DayClosureService } from './features/treasury/day-closure.service';
import { DailyCountService } from './features/treasury/daily-count.service';
import { DailyCashReportService } from './features/treasury/daily-cash-report.service';
import { Day3atiStaffSyncService } from './features/day3ati/day3ati-staff-sync.service';
import { Day3atiRolesService } from './features/day3ati/day3ati-roles.service';
import { NewsArticlesService } from './features/news/news-articles.service';
import { NewsAvailabilityService } from './features/news/news-availability.service';
import { NewsCatalogService } from './features/news/news-catalog.service';
import { NewsMediaService } from './features/news/news-media.service';
import { ComplaintsAvailabilityService } from './features/complaints/complaints-availability.service';
import { ComplaintsOfficersService } from './features/complaints/complaints-officers.service';
import { ComplaintsReportsService } from './features/complaints/complaints-reports.service';
import { ComplaintsSetupService } from './features/complaints/complaints-setup.service';
import { HomeContentAvailabilityService } from './features/home-content/home-content-availability.service';
import { HomeContentService } from './features/home-content/home-content.service';
import { StaffService } from './features/staff/staff.service';
import { ZonesService } from './features/zones/zones.service';
import { DataQualityService } from './features/quality/data-quality.service';
import { RecordReviewService } from './features/quality/record-review.service';

/**
 * One service per bounded context — no command/query handler registration, no
 * `CqrsModule`. Adding a use-case is adding a method, not adding two classes and
 * a handler binding.
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // One signing key for citizen and staff tokens alike — the unification
        // in Section 10 is what makes a single JwtAuthGuard correct.
        secret: config.getOrThrow<string>('JWT_SECRET'),
        // HS256 for every token this module signs or reads, the reset token
        // included. A session token's issuer and audience: `session-token.ts`.
        signOptions: { algorithm: SESSION_TOKEN_ALGORITHM },
        verifyOptions: { algorithms: [SESSION_TOKEN_ALGORITHM] },
      }),
    }),
  ],
  providers: [
    TenantService,
    CadastreAssetsService,
    IdentityService,
    OtpService,
    SessionRevocationService,
    StaffPresenceService,
    StaffRefreshTokenService,
    // The platform operator realm. Its JwtService is its own, built for PLATFORM_JWT_SECRET and never the
    // module's: null while the realm is not configured (platform-session-token.ts).
    {
      provide: PLATFORM_JWT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => createPlatformJwt(config.get<string>('PLATFORM_JWT_SECRET')),
    },
    PlatformRefreshTokenService,
    PlatformAuthService,
    PlatformTenantsService,
    PlatformAuditService,
    TenantProvisioningService,
    PlatformFeaturesService,
    OpenWorkReader,
    PlatformSubscriptionsService,
    RegistrationService,
    CarryForwardService,
    DocumentService,
    AuditService,
    DashboardStatsService,
    HeatmapService,
    ReportingService,
    CitizenProfileService,
    CadastreImportService,
    CitizensService,
    CitizenDuplicatesService,
    CitizenImportService,
    LandlordLinkService,
    LandlordUnlinkService,
    LandlordLinkQueueService,
    TenancyService,

    OwnershipService,
    CitizenMergeService,
    FeesService,
    FeeNoticesService,
    RecurringBillingService,
    LatePenaltyService,
    BillLifecycleService,
    CitizenCreditsService,
    WhishCheckoutService,
    CorrectionBillsService,
    ParcelDuesService,
    PaymentLedgerService,
    PaymentSettlementService,
    TreasuryLedgerService,
    TreasuryService,
    ExpensesService,
    IncomeService,
    CitizenRequestsService,
    RequestFormsService,
    RequestAnswersService,
    TreasuryMovementsService,
    TransfersService,
    DayClosureService,
    DailyCountService,
    DailyCashReportService,
    StaffService,
    Day3atiStaffSyncService,
    Day3atiRolesService,
    NewsCatalogService,
    NewsArticlesService,
    NewsMediaService,
    NewsAvailabilityService,
    HomeContentAvailabilityService,
    HomeContentService,
    ComplaintsAvailabilityService,
    ComplaintsOfficersService,
    ComplaintsSetupService,
    ComplaintsReportsService,
    ZonesService,
    CasesService,
    BuildingsService,
    OccupancyWritesService,
    UnitsService,
    UnitVisitsService,
    CensusSyncService,
    DamageService,
    ParcelCorrectionService,
    OwnerBillingService,
    FeeExemptionService,
    ArrearsService,
    ArrearsBatchService,
    ArrearsReportService,
    BuildingTypesService,
    UnitTypesService,
    FeeTypesService,
    PublicHolidaysService,
    ViolationTypesService,
    ViolationFinesService,
    UnitCorrectionService,
    RecordReviewService,
    DataQualityService,
    OtpCleanupJob,
    RecurringBillingJob,
    LatePenaltyJob,
    StaffRefreshTokenCleanupJob,
    ProvisioningJob,
  ],
  exports: [
    PlatformAuthService,
    PlatformTenantsService,
    PlatformAuditService,
    TenantProvisioningService,
    PlatformFeaturesService,
    PlatformSubscriptionsService,
    TenantService,
    CadastreAssetsService,
    IdentityService,
    OtpService,
    SessionRevocationService,
    StaffPresenceService,
    RegistrationService,
    CarryForwardService,
    DocumentService,
    AuditService,
    HeatmapService,
    ReportingService,
    CitizenProfileService,
    CadastreImportService,
    CitizensService,
    CitizenDuplicatesService,
    CitizenImportService,
    LandlordLinkService,
    LandlordUnlinkService,
    LandlordLinkQueueService,
    TenancyService,

    OwnershipService,
    CitizenMergeService,
    FeesService,
    FeeNoticesService,
    RecurringBillingService,
    LatePenaltyService,
    BillLifecycleService,
    CitizenCreditsService,
    WhishCheckoutService,
    CorrectionBillsService,
    ParcelDuesService,
    PaymentLedgerService,
    PaymentSettlementService,
    TreasuryLedgerService,
    TreasuryService,
    ExpensesService,
    IncomeService,
    CitizenRequestsService,
    RequestFormsService,
    RequestAnswersService,
    TreasuryMovementsService,
    TransfersService,
    DayClosureService,
    DailyCountService,
    DailyCashReportService,
    StaffService,
    Day3atiStaffSyncService,
    Day3atiRolesService,
    NewsCatalogService,
    NewsArticlesService,
    NewsMediaService,
    NewsAvailabilityService,
    HomeContentAvailabilityService,
    HomeContentService,
    ComplaintsAvailabilityService,
    ComplaintsOfficersService,
    ComplaintsSetupService,
    ComplaintsReportsService,
    ZonesService,
    CasesService,
    BuildingsService,
    OccupancyWritesService,
    UnitsService,
    UnitVisitsService,
    CensusSyncService,
    DamageService,
    ParcelCorrectionService,
    OwnerBillingService,
    FeeExemptionService,
    ArrearsService,
    ArrearsBatchService,
    ArrearsReportService,
    BuildingTypesService,
    UnitTypesService,
    FeeTypesService,
    PublicHolidaysService,
    ViolationTypesService,
    ViolationFinesService,
    UnitCorrectionService,
    RecordReviewService,
    DataQualityService,
    OtpCleanupJob,
    RecurringBillingJob,
    LatePenaltyJob,
    StaffRefreshTokenCleanupJob,
    ProvisioningJob,
    JwtModule,
  ],
})
export class ApplicationModule {}
