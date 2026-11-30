'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, Minus, TriangleAlert } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/*
  The pieces «لوحة التحكم» is built from, moved out of its page unchanged (PAGE-07): the four headline cards, their
  rows and links, the folding sections, the unit tiles and the shortcuts. `KpiCard` waits for the dashboard
  redesign (the user's decision, ui-ux-standards §17.1) and is not restyled here.
*/

const KPI_TONES = {
  primary: 'bg-primary/10 text-primary',
  destructive: 'bg-destructive/10 text-destructive',
  success: 'bg-success/10 text-success',
} as const;

/**
 * One headline figure, with its qualifiers under a rule beneath it.
 *
 * The top half carries what an admin came to read — a label, the number, and
 * on two of the four cards one thing that changes how the number should be
 * read (the collection meter, the households missing a size). `children` is
 * everything that explains it: the counts it is drawn from, the balance
 * behind it, and the page that owns those records.
 *
 * The rule is placed by a `flex-1` spacer rather than by margin, which is what
 * lets four cards of unequal content share one height without their panels
 * stepping down the row.
 */
export function KpiCard({
  label,
  icon: Icon,
  tone = 'primary',
  value,
  alert,
  trend,
  extra,
  loading,
  children,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: keyof typeof KPI_TONES;
  /** A node, so a money card can hand it a compacting `<Money>`. */
  value: React.ReactNode;
  /** A caveat about the figure itself, above the rule — see the population card. */
  alert?: string | null;
  /** Change against the prior complete month, on the two cards with a monthly series. */
  trend?: { pct: number; goodWhenUp: boolean; caption: string } | null;
  /** The meter, on the one card whose figure is a rate against a limit. */
  extra?: React.ReactNode;
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <article className="flex h-full flex-col rounded-xl border border-border/70 bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 pt-1 text-sm font-medium text-muted-foreground">{label}</p>
        <span
          aria-hidden
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-xl',
            KPI_TONES[tone],
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>

      {/*
        A bar the width the number will take, not an em dash.

        "—" is a *value*: on a dashboard whose whole job is to report figures,
        a card reading "—" says the municipality has none, which is a different
        and much worse claim than "this has not loaded yet". The bar is
        unmistakably an absence.
      */}
      <div className="mt-2 text-3xl font-bold leading-tight">
        {loading ? <Skeleton className="h-[1em] w-28" /> : value}
      </div>

      {!loading && trend ? (
        <div className="mt-1.5 flex items-center gap-1.5 text-xs">
          <TrendChip pct={trend.pct} goodWhenUp={trend.goodWhenUp} />
          <span className="truncate text-muted-foreground">{trend.caption}</span>
        </div>
      ) : null}

      {extra ? <div className="mt-4">{extra}</div> : null}

      {alert ? (
        <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {alert}
        </p>
      ) : null}

      {/*
        Absorbs the difference between a card carrying a meter or a warning and
        one carrying neither, so the four rules — and the detail panels under
        them — sit on one line across the row instead of stepping.
      */}
      <div className="flex-1" />

      <div className="mt-4 space-y-3 border-t border-border/60 pt-4 text-sm">
        {children}
      </div>
    </article>
  );
}

/**
 * A small +/− pill for the change beside a KPI card's figure.
 *
 * Direction (the arrow) and valence (the colour) are computed separately —
 * an increase is `success` on the collected card and `destructive` on the
 * overdue one, so the colour always means "this is moving the right way",
 * never just "the number went up".
 */
export function TrendChip({ pct, goodWhenUp }: { pct: number; goodWhenUp: boolean }) {
  const flat = Math.abs(pct) < 0.05;
  const up = pct > 0;
  const good = flat ? null : up === goodWhenUp;

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold tabular-nums',
        good === null && 'bg-muted text-muted-foreground',
        good === true && 'bg-success/10 text-success',
        good === false && 'bg-destructive/10 text-destructive',
      )}
    >
      {flat ? (
        <Minus className="size-3" aria-hidden />
      ) : up ? (
        <ArrowUp className="size-3" aria-hidden />
      ) : (
        <ArrowDown className="size-3" aria-hidden />
      )}
      {flat ? '0%' : `${up ? '+' : ''}${pct.toFixed(1)}%`}
    </span>
  );
}

/** One line of a KPI card's detail panel: a caption and its figure. */
export function DetailRow({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: React.ReactNode;
  tone?: 'default' | 'warning';
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn('text-muted-foreground', tone === 'warning' && 'text-warning')}>
        {label}
      </dt>
      <dd className={cn('font-semibold tabular-nums', tone === 'warning' && 'text-warning')}>
        {value}
      </dd>
    </div>
  );
}

/** The way out of a detail panel into the page that owns those records. */
export function DetailLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
    >
      {children}
      <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden />
    </Link>
  );
}

/**
 * A titled block that folds, and remembers whether it is folded.
 *
 * Its header keeps working as a summary while folded — the unit section's two
 * totals stay on screen whether or not the seven-tile breakdown is open — so
 * folding hides the detail, never the headline.
 */
export function FoldSection({
  id,
  title,
  icon: Icon,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const panelId = `${id}-panel`;
  const t = useTranslations('dashboard.fold');

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="group flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-transparent px-1 py-1 text-start transition-colors hover:border-border/70 hover:bg-card"
      >
        <h2 id={`${id}-title`} className="flex items-center gap-2.5 text-lg font-semibold">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <Icon className="size-4" />
          </span>
          {title}
        </h2>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          {summary}
          <ChevronDown
            aria-hidden
            className={cn('size-4 transition-transform duration-200', open && 'rotate-180')}
          />
          <span className="sr-only">{open ? t('collapse') : t('expand')}</span>
        </span>
      </button>

      {/*
        `hidden` rather than dropping the element: `aria-controls` above has to
        resolve to something for the header to announce as a control, and the
        attribute takes the panel out of both layout and the accessibility tree
        while it is folded. The children themselves are only mounted when open —
        see the note on the charts section.
      */}
      <div id={panelId} hidden={!open} className="space-y-4">
        {open ? children : null}
      </div>
    </section>
  );
}

/**
 * One municipal-unit count.
 *
 * Deliberately quieter than the KPI cards above: these are register counts,
 * read in a group of seven, and giving each the same weight as إجمالي الرسوم
 * would flatten the page into one long row of equally loud numbers. A zero is
 * muted rather than hidden — "no clinics registered" is itself a fact about
 * the municipality, and dropping the card would make the grid's shape depend
 * on the data.
 */
export function UnitTile({
  label,
  value,
  icon: Icon,
  loading,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  loading: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-4 transition-colors hover:bg-accent/40">
      <span
        aria-hidden
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          value > 0 ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="size-5" />
      </span>
      {/* `min-w-0` so a four-digit count widens the text block rather than
          pushing the icon chip out of the card. */}
      <div className="min-w-0">
        <p
          className={cn(
            'text-2xl font-bold leading-tight',
            value === 0 && 'text-muted-foreground',
          )}
        >
          {loading ? <Skeleton className="h-[1em] w-10" /> : value.toLocaleString('en-US')}
        </p>
        <p className="truncate text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

/** A card-sized link into the page that owns the records behind a number. */
export function Shortcut({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-xl border border-border/70 bg-card p-4 transition-colors hover:bg-accent"
    >
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{description}</span>
      </span>
      <ChevronLeft
        className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5 rtl:rotate-180 rtl:group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );
}
