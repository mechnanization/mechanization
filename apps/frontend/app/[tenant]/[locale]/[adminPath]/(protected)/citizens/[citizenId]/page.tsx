'use client';

import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { IdCard, Phone, Signpost, Users } from 'lucide-react';
import { getLabels, isNonPersonRecord, isOwnerRecord } from '@mechanization/shared-schemas';
import { getCitizenProfile, getMunicipalitySettings, getTenantConfig } from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useFeatureShown } from '@/lib/tenant-features';
import { useStaffQuery } from '@/lib/use-staff-query';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { useToast } from '@/components/ui/toast';
import { findLocatedProperty } from '@/lib/map-link';
import { ActivityTrail } from '@/components/admin/activity-trail';
import { AUDIT_ENTITY } from '@/lib/audit-labels';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Badge } from '@/components/ui/badge';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { Money } from '@/components/ui/money';
import { CompleteRecordDialog } from '@/components/admin/complete-record-dialog';
import { CitizenMergeNotes, useCitizenMerges } from '@/components/admin/citizen-merges';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { formatDate } from '@/lib/dates';
import { buildCitizenWelcomeMessage, buildWhatsappHref } from '@/lib/whatsapp';
import {
  BULK_SETTLE_ROLES,
  CASH_COUNTER_ROLES,
  CITIZEN_EDITOR_ROLES,
  DOCUMENT_VIEW_ROLES,
  PAYMENT_SETTLE_ROLES,
  REFERENCE_SEND_ROLES,
  hasRole,
} from '@/lib/staff-roles';
import { fromCitizenPayment, isBulkSettleable } from '@/lib/bulk-settle';
import { useBulkSelection } from '@/lib/use-bulk-selection';
import { BulkSettleBar } from '@/components/admin/bulk-settle/bulk-settle-bar';
import { InfoCard, FactList, RetainedHouseholdSection, householdFacts, present } from '@/components/admin/citizen-file/facts';
import { citizenFacts } from '@/components/admin/citizen-file/citizen-facts';
import { FeesPanel } from '@/components/admin/citizen-file/fees-panel';
import { LandlordOfSection } from '@/components/admin/citizen-file/landlord-of-section';
import { RegistrationCards } from '@/components/admin/citizen-file/registration-cards';
import { FileHeaderActions } from '@/components/admin/citizen-file/file-header-actions';

/**
 * One citizen and everything they have filed.
 *
 * The route is tenant- and admin-path-scoped (`/{tenant}/{locale}/{adminPath}/
 * citizens/{id}`) rather than a bare `/citizens/{id}`. Two reasons, both
 * structural: a citizen id alone does not say which municipality's schema to
 * read — the tenant boundary in this system is the database connection, not a
 * WHERE clause — and this page renders identity-document numbers and residency
 * status, which belong behind the same obscure staff path and role guard as
 * the rest of the portal.
 */
export default function CitizenProfilePage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; citizenId: string }>;
}) {
  const { tenant, locale, adminPath, citizenId } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const tKind = useTranslations('citizenKind');
  const t = useTranslations('citizenFile');
  // The bills panel is the Fees feature's: a municipality without it never sees one, nor what pays one (D3-201).
  const feesShown = useFeatureShown('fees');

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || undefined;
  /** «استكمال البيانات الناقصة» — always on the newest registration. */
  const [completing, setCompleting] = useState(false);
  const toast = useToast();
  const queryClient = useQueryClient();

  /*
    The file, under the key the cash page, «العقارات», «دمج ملفين»'s other half and the bulk settlement already
    invalidate, so a payment made there is on this page when the clerk comes back (PAGE-08; it was an effect).
  */
  const profile = useStaffQuery({
    queryKey: ['citizen-profile', tenant, citizenId],
    queryFn: (tok) => getCitizenProfile(tenant, tok, citizenId),
    tenant,
    base,
    token,
    errorMessage: t('page.loadFailed'),
  });
  /*
    Printed on the receipt header — the tenant config is the only source. Public and non-blocking: a failed read only
    falls back to the slug, under the key the register and the cash page read it by.
  */
  const config = useStaffQuery({
    queryKey: ['tenant-config', tenant],
    queryFn: () => getTenantConfig(tenant),
    tenant,
    base,
    token,
    errorMessage: t('page.loadFailed'),
    reference: true,
  });
  const municipalityName = config.data ? config.data.nameAr || config.data.name : config.error ? tenant : '';
  /** Office numbers printed on a receipt — see إعدادات البلدية. A receipt without them is still a receipt. */
  const settingsQuery = useStaffQuery({
    queryKey: ['municipality-settings', tenant],
    queryFn: (tok) => getMunicipalitySettings(tenant, tok),
    tenant,
    base,
    token,
    errorMessage: t('page.loadFailed'),
  });
  const settings = settingsQuery.data ?? null;
  const view = readView(profile.data, profile.error);
  const citizen = view.state === 'ready' ? view.data : null;

  /** Same gate as CitizenEditor's own, and for the same reason (DRY-12, SEC-13): this
   *  page's cards carry the same «إلغاء الربط» control, not yet role-checked of itself. */
  const canEdit = hasRole(CITIZEN_EDITOR_ROLES, role);
  /** Settling a payment belongs to the money roles server-side (`FEE_SETTLE_ROLES`),
   *  so offering it to an inspector would only earn a 403. */
  const canManage = hasRole(PAYMENT_SETTLE_ROLES, role);
  /** Cash into the safe (`CASH_COUNTER_ROLES`); a collector records his own collection instead (D13). */
  const canTakeCash = hasRole(CASH_COUNTER_ROLES, role);

  /** After a write on this page: the file read again, and every other copy of it marked stale. */
  const reload = () => queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });

  /** «دمج ملفين» — SUPER_ADMIN's alone; the server is the enforcement. */
  const canMerge = role === 'SUPER_ADMIN';
  /** The attachments open through the signed-URL route, which refuses «مشاهد فقط». */
  const canOpenDocuments = hasRole(DOCUMENT_VIEW_ROLES, role);
  /** The WhatsApp welcome carries the رقم مرجعي, which «مشاهد فقط» is never given. */
  const canSendReference = hasRole(REFERENCE_SEND_ROLES, role);
  const { merges, reload: reloadMerges } = useCitizenMerges(tenant, token, citizenId);

  /*
    «تسديد الفواتير المحددة» — `BULK_SETTLE_ROLES`, as the route; the server is
    the enforcement. Held here rather than in the fees panel because the bar and
    the dialog sit at the page's root: the panel folds (`CollapsibleSection`
    clips its content), and a sticky bar inside it would hold nowhere.
  */
  const canBulkSettle = hasRole(BULK_SETTLE_ROLES, role);
  const bulkSelection = useBulkSelection(tenant);
  const { reconcile: reconcileBulk } = bulkSelection;
  // Each read of the file drops a ticked bill that has been paid, or sent for review, since.
  useEffect(() => {
    if (!citizen) return;
    reconcileBulk(
      citizen.payments.map((row) => ({ bill: fromCitizenPayment(citizen, row), settleable: isBulkSettleable(row) })),
    );
  }, [citizen, reconcileBulk]);

  /*
    A first read that failed. A file that does not exist is the server's own coded answer («CITIZEN_NOT_FOUND», in the
    page's language), and reading it again would only say it again; anything else can be retried. The way back is to
    the register, where the file was opened from — it was the dashboard.
  */
  if (view.state === 'failed') {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackLink fallbackHref={`${base}/citizens`} label={t('page.back')} />
        <ErrorState
          description={profile.refusal ?? view.error}
          offline={profile.offline}
          onRetry={profile.refusal ? undefined : profile.refetch}
        />
      </div>
    );
  }

  if (!citizen) {
    return (
      <LoadingState fullHeight />
    );
  }

  const labels = getLabels(locale);

  /*
    «غير مقيم في البلدة» — a short record, not a household file.

    It decides what this page is allowed to present as current, and that is a
    stronger statement than "which fields are filled". A record converted from a
    household keeps every household column it was filed with — the edit form
    stops asking and the server stops writing them (`citizenColumnsForEdit`),
    and nothing is erased. So the values are still there to render, and
    rendering them beside the maintained ones would put a blood type nobody has
    confirmed since the conversion on the same footing as the phone number an
    officer verified this week. They go into «بيانات محفوظة» below instead,
    which says what they are.
  */
  /** Not a household: «غير مقيم في البلدة», «تركة» or «جهة أو وقف» (0076). */
  const isNonResident = isOwnerRecord(citizen.residence);
  const nonPerson = isNonPersonRecord(citizen.residence) ? citizen.residence : null;

  // What they hold now — a tenancy they left is history, not a property.
  const propertyCount = citizen.registrations.reduce(
    (total, registration) =>
      total + registration.properties.filter((property) => !property.endedAt).length,
    0,
  );

  /**
   * Whether any registration is carrying unverified fields.
   *
   * The «العقارات» fold is what closed over «يتطلب مراجعة» and its
   * «استكمال البيانات الناقصة» button — the banner is the one thing on this
   * page that says the record below it should not be read at face value, and a
   * section that arrives shut says the opposite. So the fold is conditional:
   * put away for a file with nothing outstanding, open for the file that is
   * the reason this queue exists.
   */

  const locatedProperty = findLocatedProperty(
    citizen.registrations.flatMap((registration) =>
      registration.properties.filter((property) => !property.endedAt),
    ),
  );

  const waMessage = buildCitizenWelcomeMessage({
    fullName: citizen.fullName,
    gender: citizen.gender,
    referenceNumber: citizen.referenceNumber,
    municipalityName,
  });
  const waHref = canSendReference ? buildWhatsappHref(citizen.whatsapp || citizen.phone, waMessage) : null;


  const { identityFacts, contactFacts, registrationFacts } = citizenFacts({
    citizen,
    labels,
    isNonResident,
    nonPerson,
    tKind,
    canSendReference,
    waMessage,
    t,
  });

  /*
    ## The layout

    A two-column reading page, not a stack of closed drawers.

    What this replaced: «البيانات الشخصية»، «الرسوم والمدفوعات» and «العقارات»
    were three accordions, all three shut on arrival. Every visit to this page
    — the counter clerk checking a phone number, the collector checking a
    balance, the inspector checking which flat — began with the same two or
    three clicks, and the summary line on a closed section was the compensation
    for that rather than a feature. A record that decides what somebody is
    charged should not open folded.

    So: who this is and how to reach them lives in a rail that stays put while
    the long things scroll beside it, and the long things — the ledger, the
    properties, the trail — are simply open. The rail is `lg:sticky` only where
    there is height to hold it; on a phone it is the first thing on the page,
    which is also the right order there.

    The fold is kept for exactly the two blocks that earn it: «بيانات محفوظة»,
    which is by definition not current, and the activity trail, which is long
    and is read on purpose rather than in passing.
  */
  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/citizens`} label={t('page.back')} />

      {/* A re-read that failed keeps the file on screen, and whatever is open on it (STA-1). */}
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={profile.refetch} />
      ) : null}

      {/* ── Identity bar ────────────────────────────────────────────── */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0 space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {citizen.fullName}
            </h1>

            {/*
              الرقم المرجعي and الهاتف used to repeat here, under the name. They
              were promoted into the headline back when the facts lived in a
              folded section three clicks away — which they no longer do:
              «بيانات التسجيل» states the reference and «التواصل» states the
              phone, both labelled, both on the first screen. Two copies of the
              same number a hand's width apart is not emphasis, it is a reader
              checking whether they are the same number.
            */}
            <div className="flex flex-wrap items-center gap-1.5">
              {isNonResident ? (
                <Badge variant="soft-info">
                  {labels.citizenResidence[citizen.residence as keyof typeof labels.citizenResidence]}
                  {!nonPerson && citizen.residencePlace ? ` — ${citizen.residencePlace}` : ''}
                </Badge>
              ) : null}
              {/*
                A deactivated record reads exactly like a live one otherwise —
                same name, same properties, same outstanding balance — and it is
                the one thing about it that changes what a clerk should do with
                what follows. ملفّي has said this to the citizen since it was
                built; the staff page that decides things never did.
              */}
              {!citizen.isActive ? (
                <Badge variant="soft-warning">{t('page.deactivatedRecord')}</Badge>
              ) : null}
              {/*
                الجنس, فئة الدم and صفة الإقامة used to sit here too. They are
                facts about the person, and «الهوية» — now directly below the
                headline rather than off in a rail — states all three with their
                own labels. A pill reading «ذكر» beside a pill reading «من سكان
                الضيعة» makes the reader work out what each one is answering; the
                card says «الجنس: ذكر» and asks nothing of them.

                What stays is the two that are not facts but standing: a record
                that is deactivated, and an owner who does not live here. Both
                change what a clerk should do with everything under them, which
                is what earns a place in the headline.
              */}
            </div>
          </div>

          <FileHeaderActions
            citizen={citizen}
            base={base}
            tenant={tenant}
            token={token}
            locale={locale}
            canEdit={canEdit}
            canMerge={canMerge}
            merges={merges}
            waHref={waHref}
            locatedProperty={locatedProperty}
            onMerged={(result) => {
              toast.success(t('page.merged'));
              if (result.keepId === citizen.id) {
                void reload();
                void reloadMerges();
              } else {
                router.push(`${base}/citizens/${encodeURIComponent(result.keepId)}`);
              }
            }}
          />
        </div>

        <CitizenMergeNotes
          merges={merges}
          citizenId={citizen.id}
          base={base}
          tenant={tenant}
          token={token}
          locale={locale}
          canMerge={canMerge}
          onChanged={() => {
            toast.success(t('page.unmerged'));
            void reload();
            void reloadMerges();
          }}
        />

        {/*
          ── At a glance ──

          The three numbers somebody came to this page for, answered before any
          section is read. The balance leads because it is the only one of the
          three that is ever urgent. Only a debt gets a colour: the balance is
          destructive where something is overdue and plain otherwise, so the page
          never says «لا مستحقات» in the colour of a debt, and a file where
          nothing is owed does not shout. The tone is on the figure, never the
          cell — a red tile for a routine unpaid fee reads as an emergency.
        */}
        <StatStrip>
          <StatItem
            label={t('page.outstanding')}
            className={citizen.fees.overdueTotal > 0 ? 'text-destructive' : undefined}
            value={
              citizen.fees.outstandingTotal > 0 ? (
                <Money amount={citizen.fees.outstandingTotal} wrap />
              ) : (
                <span>{t('page.nothingDue')}</span>
              )
            }
            hint={
              citizen.fees.overdueTotal > 0
                ? t('page.includesOverdue')
                : undefined
            }
          />
          <StatItem
            label={t('page.properties')}
            value={propertyCount}
            hint={t('page.currentlyHeld')}
          />
          <StatItem
            label={t('page.applications')}
            value={citizen.registrations.length}
            hint={formatDate(citizen.registeredAt)}
          />
        </StatStrip>
      </header>

      <div className="space-y-5">
        {/*
          ── Who this is ──

          The identity cards run across the top, full width, instead of down a
          sticky rail beside the record. A rail made them a sidebar — context you
          read past on the way to the file — when they answer «مين هيدا؟», which
          is the first question anyone opening this page has and the one to
          settle before the page starts listing what the person owns and owes.

          The cards stretch to one height, which is grid's default and why there
          is no `items-start` here. «الهوية» carries nine facts and «التواصل»
          two, so the short ones do carry empty space — but a row whose cards all
          end on the same line reads as one band of identity, and four different
          bottom edges read as four things that happened to land near each other.
        */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <InfoCard icon={IdCard} title={t('page.identity')}>
            <FactList facts={identityFacts} />
          </InfoCard>

          {present(contactFacts).length > 0 ? (
            <InfoCard icon={Phone} title={t('page.contact')}>
              <FactList facts={contactFacts} />
            </InfoCard>
          ) : null}

          {/*
            «الأسرة» belongs to a household file. A non-resident record is asked
            for none of it (`nonResidentOwnerPersonalSchema`), so whatever a
            converted record still holds is shown below under «بيانات محفوظة»,
            where it is labelled as kept rather than current.
          */}
          {!isNonResident && present(householdFacts(citizen, locale, t)).length > 0 ? (
            <InfoCard icon={Users} title={t('page.household')}>
              <FactList facts={householdFacts(citizen, locale, t)} />
            </InfoCard>
          ) : null}

          <InfoCard icon={Signpost} title={t('page.registration')}>
            <FactList facts={registrationFacts} />
          </InfoCard>
        </section>

        {/*
          Outside the grid: «بيانات محفوظة» is a full-width note about the cards
          above it — values a converted record still holds that the form no
          longer asks for — and not a fifth card standing among them as though
          it were current.
        */}
        <RetainedHouseholdSection citizen={citizen} locale={locale} />

        {/* ── Main: what the record says ──────────────────────────── */}
        <div className="space-y-5">
          {feesShown ? (
            <FeesPanel
              citizen={citizen}
              payments={citizen.payments}
              fees={citizen.fees}
              canManage={canManage}
              canTakeCash={canTakeCash}
              selection={canBulkSettle ? bulkSelection : null}
              municipalityName={municipalityName}
              governorate={settings?.governorate}
              councilDecisionRef={settings?.councilDecisionRef}
              district={settings?.district}
              contactPhone={settings?.contactPhone}
              officeWhatsapp={settings?.whatsappNumber}
              locale={locale}
            />
          ) : null}

          {/*
            «العقارات» lives on its own page now — the button in the header —
            so the file no longer carries a folded copy of it.

            What stays is what only that section held about the *application*
            rather than the property: the fields left unconfirmed, with the way
            to complete them; what the officer wrote down; the scanned papers.
            Shown open, and only on an application that has any of them, so a
            settled file shows nothing here at all.
          */}
          <RegistrationCards
            citizen={citizen}
            base={base}
            tenant={tenant}
            token={token}
            locale={locale}
            canEdit={canEdit}
            canOpenDocuments={canOpenDocuments}
            onComplete={() => setCompleting(true)}
          />

          {citizen.landlordOf && citizen.landlordOf.length > 0 ? (
            <LandlordOfSection
              cards={citizen.landlordOf}
              base={base}
              tenant={tenant}
              token={token}
              canEdit={canEdit}
              onChanged={() => void reload()}
              locale={locale}
            />
          ) : null}

          {/* «ربط مالك بمستأجر», «تسجيل مواطن» and the rest are filed against
              the `User` row this page is showing — see AUDIT_ENTITY.citizen. */}
          <ActivityTrail
            tenant={tenant}
            locale={locale}
            base={base}
            entityType={AUDIT_ENTITY.citizen}
            entityId={citizenId}
          />
        </div>
      </div>

      {/* Mounted once at the page root rather than inside the registration
          card that opens it: the card sits in a `CollapsibleSection`, and a
          dialog rendered inside a section the clerk can fold would unmount
          mid-edit. It always edits the newest registration — see the banner. */}
      <CompleteRecordDialog
        open={completing}
        onOpenChange={setCompleting}
        tenant={tenant}
        base={base}
        token={token}
        citizenId={citizenId}
        citizenName={citizen.fullName}
        locale={locale}
        onSaved={() => void reload()}
      />

      {/* «تسديد الفواتير المحددة» — sticky at the foot while a bill is ticked; a direct child of the root. */}
      {canBulkSettle && token ? (
        <BulkSettleBar
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          selection={bulkSelection}
          onSettled={() => void reload()}
          onStale={() => void reload()}
        />
      ) : null}
    </div>
  );
}
