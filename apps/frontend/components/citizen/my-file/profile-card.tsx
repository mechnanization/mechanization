'use client';

import { useTranslations } from 'next-intl';
import {
  Building2,
  CalendarDays,
  Check,
  Copy,
  FileDigit,
  Flag,
  HeartHandshake,
  Home,
  IdCard,
  LogOut,
  MessageCircle,
  Phone,
  User,
  Users,
} from 'lucide-react';
import { getLabels, isNonPersonRecord } from '@mechanization/shared-schemas';
import type { MyCitizenSummary } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * First letters of the first two words, for the avatar.
 *
 * Arabic has no case, so this is not "initials" in the Latin sense — it is the
 * opening letter of the given name and of the family name, which is what a
 * clerk writes on a folder tab.
 */
function initials(fullName: string | undefined): string {
  if (!fullName) return '—';
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '—';
  const first = words[0][0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : '';
  return `${first}${last}`;
}

/**
 * One labelled fact in the profile grid.
 *
 * Renders nothing at all when the municipality holds no value — an empty row
 * saying «الحالة الاجتماعية —» tells a citizen nothing and makes the grid
 * ragged. The grid is a `<dl>` because that is what a list of labelled values
 * is, and a screen reader then reads the label with its value rather than
 * announcing nine loose strings.
 */
function Detail({
  icon: Icon,
  label,
  value,
  hint,
  mono,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | null | undefined;
  hint?: string;
  mono?: boolean;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3 p-4 sm:border-b sm:border-e last:sm:border-e-0">
      <span
        aria-hidden
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd
          /*
            Words wrap, numbers truncate.

            `truncate` on everything was right while every value here was a
            phone number or a masked document tail — short, LTR, and no worse
            for being clipped. اسم الأم وشهرتها is neither: it is three Arabic
            words in a third-width cell, and a name silently cut at the edge is
            the one value on this page a person is here to check character by
            character.
          */
          className={cn('font-medium', mono ? 'truncate font-mono' : 'break-words')}
          dir={mono ? 'ltr' : undefined}
          // `text-start` restores reading order for the LTR values above,
          // which would otherwise be flush-right inside this RTL column.
          style={mono ? { textAlign: 'start' } : undefined}
        >
          {value}
        </dd>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}

/**
 * Who the citizen is and what the municipality holds about them: the banner at the top of «ملفّي», with the
 * رقم مرجعي to copy and «خروج». Moved out of the page (PAGE-16) with its JSX unchanged.
 */
export function ProfileCard({
  summary,
  locale,
  copied,
  copyReference,
  signOut,
}: {
  summary: MyCitizenSummary | null;
  locale: string;
  copied: boolean;
  copyReference: (value: string) => void;
  signOut: () => void;
}) {
  const labels = getLabels(locale);
  const t = useTranslations('myFile.profile');
  const tKind = useTranslations('citizenKind');
  // A household's details — not an estate's or an institution's (0076), which is asked none of them.
  const household = !isNonPersonRecord(summary?.residence);
  return (
    <Card className="overflow-hidden">
      <div className="border-b bg-primary/5 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span
            aria-hidden
            className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary text-2xl font-bold text-primary-foreground"
          >
            {initials(summary?.fullName)}
          </span>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                {summary?.fullName ?? '—'}
              </h1>
              {summary && !summary.isActive ? (
                <Badge variant="outline" className="border-warning/40 bg-warning/10 text-warning">
                  {t('disabledAccount')}
                </Badge>
              ) : null}
              {/*
                نوع الملف, said plainly. Somebody registered as living outside
                the town is asked for less and billed differently, and this
                page otherwise gave no hint that the municipality holds them
                as anything other than an ordinary household — so the page
                looked to them like a household file missing half its fields.
              */}
              {summary?.residence && summary.residence !== 'RESIDENT' ? (
                <Badge variant="soft-info">
                  {labels.citizenResidence[summary.residence as keyof typeof labels.citizenResidence] ??
                    summary.residence}
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summary?.referenceNumber ? (
                <button
                  type="button"
                  onClick={() => copyReference(summary.referenceNumber!)}
                  className="inline-flex items-center gap-2 rounded-md border bg-background px-2.5 py-1 font-mono text-sm transition-colors hover:bg-accent"
                  dir="ltr"
                  title={t('copyReference')}
                >
                  {summary.referenceNumber}
                  {copied ? (
                    <Check className="size-3.5 text-success" aria-hidden />
                  ) : (
                    <Copy className="size-3.5 text-muted-foreground" aria-hidden />
                  )}
                </button>
              ) : null}
              {summary?.registeredAt ? (
                <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                  <CalendarDays className="size-3.5" aria-hidden />
                  {t('registered', { date: formatDate(summary.registeredAt) })}
                </span>
              ) : null}
            </div>
          </div>

          <Button variant="outline" onClick={signOut} className="w-full sm:w-auto">
            <LogOut className="size-4" aria-hidden />
            {t('signOut')}
          </Button>
        </div>
      </div>

      {/* ── The details themselves ── */}
      <CardContent className="p-0">
        <dl className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 md:grid-cols-3">
          <Detail icon={Phone} label={t('phoneNumber')} value={summary?.phone} mono />
          <Detail icon={MessageCircle} label={t('whatsapp')} value={summary?.whatsapp} mono />
          {/*
            اسم الأم وشهرتها — first among the details, because it is what the
            municipality now uses to tell this person from a namesake, and
            because a wrong one is invisible to everybody except them. Absent
            on a file recorded before it was asked for, where `Detail` drops
            the row rather than printing a dash the reader would take for an
            answer.
          */}
          {/* Not on an estate or an institution (0076): it is not a household, and nothing here is asked of it. */}
          {household ? (
            <Detail
              icon={User}
              label={t('motherName')}
              value={summary?.motherName}
            />
          ) : null}
          {/*
            «غير مقيم في البلدة» — where they live, and who holds their keys
            here. The municipality asks for these instead of a household, and
            until now this page showed neither: the one person who could say
            the cousin's number had changed was shown a file that did not
            mention him.

            Gated on نوع الملف rather than on the values being present, which
            is not the same test. Converting a record back to a household file
            keeps `residencePlace` and the local contact rather than erasing
            them (`citizenColumnsForEdit`) — right for the data, wrong for a
            page that would then tell a household living in the town that
            their «مكان الإقامة» is somewhere else.
          */}
          {summary?.residence === 'NON_RESIDENT_OWNER' ? (
            <>
              <Detail
                icon={Home}
                label={t('residencePlace')}
                value={summary.residencePlace}
              />
              <Detail
                icon={User}
                label={t('localContact')}
                value={summary.localContactName}
              />
              <Detail
                icon={Phone}
                label={t('localContactPhone')}
                value={summary.localContactPhone}
                mono
              />
            </>
          ) : null}
          {/* «تركة» or «جهة أو وقف» (0076): who speaks for the heirs, or for the body. */}
          {summary?.residence === 'ESTATE' || summary?.residence === 'INSTITUTION' ? (
            <>
              <Detail
                icon={User}
                label={tKind(summary.residence === 'ESTATE' ? 'estateRepresentative' : 'institutionRepresentative')}
                value={summary.localContactName}
              />
              <Detail icon={Phone} label={tKind('representativePhone')} value={summary.localContactPhone} mono />
            </>
          ) : null}
          {household ? (
            <>
              <Detail
                icon={IdCard}
                label={
                  summary?.identityDocType
                    ? (labels.identityDocType[summary.identityDocType as never] ?? (t('identityDocument')))
                    : (t('identityDocument'))
                }
                value={summary?.identityDocNumberMasked}
                mono
                hint={t('maskedHint')}
              />
              <Detail
                icon={Flag}
                label={t('nationality')}
                value={
                  summary?.nationality ??
                  (summary?.isLebanese ? (t('lebanese')) : null)
                }
              />
              <Detail
                icon={Home}
                label={t('residencyStatus')}
                value={
                  summary?.residentStatus
                    ? (labels.residentStatus[summary.residentStatus as never] ?? summary.residentStatus)
                    : null
                }
              />
              <Detail
                icon={HeartHandshake}
                label={t('maritalStatus')}
                value={
                  summary?.maritalStatus
                    ? (labels.maritalStatus[summary.maritalStatus as never] ?? summary.maritalStatus)
                    : null
                }
              />
              <Detail
                icon={Users}
                label={
                  t('householdMembers')
                }
                value={
                  summary?.actualHouseholdMembers
                    ? String(summary.actualHouseholdMembers)
                    : summary?.totalRegisteredMembers
                      ? String(summary.totalRegisteredMembers)
                      : null
                }
              />
              {/*
                إجمالي المسجلين في القيد earns a row only where it differs from
                the household actually in the house.
              */}
              {summary?.totalRegisteredMembers != null &&
              summary?.actualHouseholdMembers != null &&
              summary.totalRegisteredMembers > summary.actualHouseholdMembers ? (
                <Detail
                  icon={Users}
                  label={t('registeredMembers')}
                  value={String(summary.totalRegisteredMembers)}
                />
              ) : null}
              <Detail
                icon={FileDigit}
                label={t('civilRecordNumber')}
                value={summary?.civilRecordNumberMasked}
                mono
              />
            </>
          ) : null}
          <Detail
            icon={Building2}
            label={t('propertiesCount')}
            value={summary ? String(summary.properties.length) : null}
          />
        </dl>
      </CardContent>
    </Card>
  );
}
