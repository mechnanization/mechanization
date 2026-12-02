'use client';

import { isValidElement, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Archive,
  Droplet,
  FileDigit,
  Flag,
  Heart,
  Home,
  IdCard,
  MessageCircle,
  Phone,
  User,
  Users,
} from 'lucide-react';
import { getLabels, isOwnerRecord } from '@mechanization/shared-schemas';
import type {
  CitizenProfile,
} from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { formatPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { buildWhatsappHref } from '@/lib/whatsapp';

/** The citizen file's translator, handed to the plain functions that build its facts. */
export type CitizenFileT = ReturnType<typeof useTranslations<'citizenFile'>>;

export interface FactItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: React.ReactNode;
  /** Latin-script content (numbers, phones) that must not mirror in RTL. */
  ltr?: boolean;
  /**
   * A line under the value saying how much weight it still carries.
   *
   * There are now two kinds of value on this page that look identical and are
   * not: one the register keeps asking about, and one it stored once and no
   * longer maintains — a Lebanese citizen's identity document, a household's
   * details after the file was converted to «غير مقيم في البلدة». A number
   * nobody has been asked to confirm for a year should not be read the same way
   * as this morning's phone call, and the only place to say so is next to it.
   */
  hint?: string;
}

/**
 * «لم يُسأل» — the value nobody was asked for, said out loud.
 *
 * Distinct from a fact that is simply absent (`present` drops those): there are
 * fields where the *absence itself* is the finding and hiding the row hides it.
 * اسم الأم is the one this exists for — null on every household filed before
 * migration 0044, and reading that as "this person's file differs from their
 * namesake's" is exactly the confusion the field was added to end.
 */
export function NotAsked() {
  const t = useTranslations('citizenFile');
  return (
    <span className="font-normal text-muted-foreground">
      {t('facts.notAsked')}
    </span>
  );
}

/**
 * «محفوظ من تسجيل سابق — لم يعد يُطلب»: an identity document still on file.
 *
 * The register stopped asking a Lebanese citizen for one (see
 * `personalDetailsObject.identityDocType`), and deliberately did not erase the
 * real numbers already stored — an edit that no longer sends the field leaves
 * the stored value alone. So a number shown here is a number *nobody has been
 * asked to confirm since*, which is a different thing from the phone an officer
 * verified last week, and the difference matters most to whoever is about to
 * rely on it to tell two people apart. اسم الأم is what does that job now.
 *
 * Silent for a non-Lebanese person: their passport number is still asked for,
 * «إلزامي إن وجد», so it is maintained like any other field. Silent too when
 * `isLebanese` is itself unknown — this line is an assertion about the record's
 * upkeep, and there is no making one without knowing which rule it fell under.
 */
export function legacyDocumentHint(citizen: CitizenProfile, t: CitizenFileT): string | undefined {
  if (citizen.isLebanese !== true) return undefined;
  if (!citizen.identityDocType && !citizen.identityDocNumber) return undefined;
  return t('facts.legacyDocument');
}

/**
 * «الأسرة» — the household counts, as one list both readers share.
 *
 * Shared because the same values are shown in two places with two different
 * meanings: current, on a household file, and retained-but-unmaintained on a
 * record converted to «غير مقيم في البلدة». Building the list twice would let
 * the two drift, and it is the converted record — the rarer one — whose copy
 * nobody would notice going stale.
 */
export function householdFacts(citizen: CitizenProfile, locale: string, t: CitizenFileT): FactItem[] {
  const labels = getLabels(locale);

  /*
    إجمالي المسجلين في القيد is worth a row only when it differs from the
    household actually living in the house — otherwise it repeats the number
    directly above it.
  */
  const splitHousehold =
    citizen.totalRegisteredMembers != null &&
    citizen.actualHouseholdMembers != null &&
    citizen.totalRegisteredMembers > citizen.actualHouseholdMembers;

  return [
    {
      icon: Heart,
      label: t('facts.maritalStatus'),
      value: citizen.maritalStatus
        ? (labels.maritalStatus?.[citizen.maritalStatus as never] ?? citizen.maritalStatus)
        : undefined,
    },
    {
      icon: Users,
      label: t('facts.familyMembers'),
      value: (citizen.actualHouseholdMembers ?? citizen.totalRegisteredMembers)?.toString(),
    },
    ...(splitHousehold
      ? [
          {
            icon: Users,
            label: t('facts.totalRegistered'),
            value: citizen.totalRegisteredMembers!.toString(),
          },
        ]
      : []),
  ];
}

/**
 * What an owner record — «غير مقيم في البلدة», «تركة», «جهة أو وقف» — still
 * holds from when it was a household.
 *
 * Nothing is erased by the conversion — the edit form stops asking and the
 * server stops writing these columns, and the values filed before it stay
 * (`citizenColumnsForEdit`). That is the right call for data and the wrong one
 * for a page that renders them among the maintained fields, because a صفة
 * الإقامة that has not been asked about since the record became an owner's
 * record is not this person's صفة الإقامة — it is a fact about a household file
 * that no longer exists, and «صفة الإقامة» offers no true answer for someone
 * living in Abidjan anyway.
 *
 * So: kept, shown, closed by default, and labelled for what it is. Absent
 * entirely on a record that was never a household, which is most of them.
 */
export function RetainedHouseholdSection({
  citizen,
  locale,
}: {
  citizen: CitizenProfile;
  locale: string;
}) {
  const tKind = useTranslations('citizenKind');
  const t = useTranslations('citizenFile');
  // Any record that is not a household — a converted file keeps what it held (0076 too).
  if (!isOwnerRecord(citizen.residence)) return null;

  const labels = getLabels(locale);
  const kind = (labels.citizenResidence as Record<string, string>)[citizen.residence ?? ''] ?? String(citizen.residence);

  const identity = present([
    {
      icon: User,
      label: t('facts.motherName'),
      value: citizen.motherName ?? undefined,
    },
    {
      icon: User,
      label: t('facts.gender'),
      value: labels.gender[citizen.gender as never] ?? citizen.gender,
    },
    {
      icon: Droplet,
      label: t('facts.bloodType'),
      value: citizen.bloodType
        ? (labels.bloodType?.[citizen.bloodType as never] ?? citizen.bloodType)
        : undefined,
    },
    {
      icon: Flag,
      label: t('facts.nationality'),
      value: citizen.nationality,
    },
    {
      icon: Home,
      label: t('facts.residencyStatus'),
      value: labels.residentStatus[citizen.residentStatus as never] ?? citizen.residentStatus,
    },
    {
      icon: IdCard,
      label: t('facts.idDocument'),
      value: citizen.identityDocNumber,
      ltr: true,
    },
    {
      icon: FileDigit,
      label: t('facts.civilRecordNo'),
      value: citizen.civilRecordNumber,
      ltr: true,
    },
    {
      icon: FileDigit,
      label: t('facts.residencyPermitNo'),
      value: citizen.residencyNumber,
      ltr: true,
    },
  ]);

  const household = present(householdFacts(citizen, locale, t));
  if (identity.length === 0 && household.length === 0) return null;

  return (
    <CollapsibleSection
      id="retained"
      title={t('facts.retainedTitle')}
      icon={Archive}
      defaultOpen={false}
      summary={
        <span className="text-muted-foreground">
          {t('facts.fieldCount', { count: identity.length + household.length })}
        </span>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg border bg-muted/20 p-3 text-sm leading-relaxed text-muted-foreground">
          {tKind('retainedNote', { kind })}
        </p>
        {/* One section above the other, split by the same coloured rule the
            property cards use between their sections (`SECTION_RULE`, spelled
            out here because Tailwind only generates classes written literally). */}
        <div className="[&>*+*]:border-t-2 [&>*+*]:border-primary/30 [&>*+*]:pt-3">
          <FactSection title={t('facts.identity')} facts={identity} />
          <FactSection title={t('facts.household')} facts={household} />
        </div>
      </div>
    </CollapsibleSection>
  );
}

/**
 * Drops the facts this citizen has no value for.
 *
 * Filtering the *list* rather than having each field render itself as null is
 * what keeps the grids aligned: a self-nulling field still occupies no cell,
 * so the ones after it slide into different columns for every citizen, and no
 * two profiles line up the same way. Filtering first means the grid only ever
 * receives cells it will actually fill.
 */
export function present(facts: FactItem[]): FactItem[] {
  return facts.filter((fact) => fact.value != null && fact.value !== '');
}

/**
 * One row on a منشأة card: label at the inline start, value at the inline end,
 * a hairline under it, the same padding as every other row on the card.
 *
 * Declared once rather than repeated, because "equal padding for all rows" is
 * a property of the card that three copies of a class string do not keep.
 */
export const UNIT_ROW =
  'flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border/50 py-2 last:border-0';

/**
 * A responsive grid of cards that stops before it becomes a scroll.
 *
 * One per منشأة means a household with twelve flats gets twelve cards, and
 * twelve of anything below «الرسوم والمدفوعات» pushes «سجل الموظفين» off the
 * end of a phone. Six is two full rows on a laptop and one on a wide screen —
 * enough to see the shape of what they hold — and the rest are one tap away
 * with the count on the button, so nobody has to wonder whether the list ended
 * or was cut.
 *
 * Nothing is hidden from a browser's find-in-page that was not already: the
 * cards beyond the cap are not rendered, the same as any paginated list. The
 * count on the button is what tells a reader to open it.
 *
 * ## The columns follow the count
 *
 * A fixed two- or three-column grid left one card in a half-width box beside
 * nothing, and four as three-and-an-orphan. So the shape is chosen from how
 * many cards are shown, and no row is ever left part-empty:
 *
 *   1 → one card, the full width
 *   2 → two halves
 *   3 → three across on a wide screen
 *   4 and up → two per row; with an odd count the last card takes the row
 *
 * Responsive underneath: one card per row on a phone, at most two from `md`
 * (a tablet, or a laptop with the sidebar open), and three only from `xl`,
 * where a third of the content column is still wide enough for a card's
 * label-and-value rows.
 */
export function CardGrid({
  items,
  initial = 6,
}: {
  items: React.ReactNode[];
  initial?: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const t = useTranslations('citizenFile');
  const hidden = items.length - initial;
  const shown = showAll ? items : items.slice(0, initial);
  const count = shown.length;

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'grid gap-3',
          count === 2 && 'md:grid-cols-2',
          count === 3 && 'md:grid-cols-2 xl:grid-cols-3',
          count >= 4 && 'md:grid-cols-2',
        )}
      >
        {shown.map((item, index) => {
          // The odd card out on a two-column row takes the whole row. With
          // three, that is only until `xl`, where all three fit across.
          const loneLast = index === count - 1 && count >= 3 && count % 2 === 1;
          return (
            <div
              key={isValidElement(item) && item.key != null ? item.key : index}
              className={cn(
                'min-w-0',
                loneLast && (count === 3 ? 'md:col-span-2 xl:col-span-1' : 'md:col-span-2'),
              )}
            >
              {item}
            </div>
          );
        })}
      </div>
      {hidden > 0 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 w-full sm:w-auto"
          onClick={() => setShowAll((open) => !open)}
        >
          {showAll
            ? t('facts.showFewer')
            : t('facts.showAll', { count: items.length })}
        </Button>
      ) : null}
    </div>
  );
}

/** A titled card in the rail. The same chrome `CollapsibleSection` wears, minus
 *  the fold — these are the facts the page is read for, so they do not fold. */
export function InfoCard({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card">
      {/*
        The heading is a caption, not a title. It names the card for someone
        scanning the rail and then gets out of the way of the facts, which are
        what the rail is read for — so it is muted and small rather than another
        line of body-weight text competing with the values under it.
      */}
      <h2 className="flex items-center gap-2 border-b px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3.5 shrink-0" aria-hidden />
        {title}
      </h2>
      <div className="px-4 py-1">{children}</div>
    </section>
  );
}

/**
 * One fact per line, label and value sharing it — the rail, the «المالك»
 * section of a property card, and the kept household file all use it.
 *
 * Caption-over-value, with an icon each, was the old shape: it turned five
 * facts into ten lines and the card stopped reading as a record and started
 * reading as a form. So: caption at the inline start, value at the inline end,
 * a hairline between. No icons — a person glyph repeated beside
 * الاسم, اسم الأم and الجنس distinguishes nothing, and three of them in a column
 * is just texture. The card's own heading carries the only icon that says
 * anything.
 */
function FactRow({ label, value, ltr, hint }: FactItem) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/50 py-2.5 last:border-0">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-end text-sm font-medium">
        {/*
          `dir` belongs on an inline `<bdi>`, never on the block `<dd>`: a
          block carrying dir="ltr" also flips its text-align, so a document
          number jumped to the opposite edge from the Arabic values around it.
          `<bdi>` keeps the digits left-to-right without moving the line.
        */}
        {ltr ? <bdi dir="ltr">{value}</bdi> : value}
        {hint ? (
          <span className="mt-0.5 block text-xs font-normal leading-snug text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

/** `FactSection` without the heading — the card above it already carries one. */
export function FactList({ facts }: { facts: FactItem[] }) {
  const shown = present(facts);
  if (shown.length === 0) return null;
  return (
    <dl>
      {shown.map((fact) => (
        <FactRow key={fact.label} {...fact} />
      ))}
    </dl>
  );
}

/**
 * A labelled block of facts, absent entirely when the citizen has none of them.
 *
 * Rows, like `FactList` beside it: label at the start, value at the far edge,
 * a hairline between. The parent separates one section from the next.
 */
function FactSection({ title, facts }: { title: string; facts: FactItem[] }) {
  const shown = present(facts);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      <dl>
        {shown.map((fact) => (
          <FactRow key={fact.label} {...fact} />
        ))}
      </dl>
    </div>
  );
}

/** Small icon + label heading used inside a property or attachment block. */
export function SubHeading({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <p className="flex items-center gap-1.5 text-sm font-medium">
      <Icon className="size-4 text-muted-foreground" aria-hidden />
      {children}
    </p>
  );
}

/** Tap-to-call, kept LTR so the number is not mirrored — drawn as `WhatsAppPhoneLink` is, so the two line up. */
export function PhoneLink({ phone }: { phone: string }) {
  const t = useTranslations('citizenFile');
  const label = t('facts.call');
  return (
    <a
      href={`tel:${phone}`}
      dir="ltr"
      className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
      title={label}
      aria-label={`${label} ${formatPhone(phone)}`}
    >
      <Phone className="size-3.5 text-primary" aria-hidden />
      <span>{formatPhone(phone)}</span>
    </a>
  );
}

/** Click-to-chat WhatsApp link, kept LTR with emerald accent. */
export function WhatsAppPhoneLink({ phone, message }: { phone: string; message?: string }) {
  const tCommon = useTranslations('common');
  const href = buildWhatsappHref(phone, message ?? '') ?? `https://wa.me/${phone.replace(/\D/g, '')}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      dir="ltr"
      className="inline-flex items-center gap-1.5 font-medium text-success hover:text-success hover:underline"
      title={tCommon('openInWhatsapp')}
    >
      <MessageCircle className="size-3.5 text-success" aria-hidden />
      <span>{formatPhone(phone)}</span>
    </a>
  );
}
