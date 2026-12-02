'use client';

import Link from 'next/link';
import type { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Archive,
  Building2,
  CheckCircle2,
  Clock3,
  FileQuestion,
  GitMerge,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  RotateCcw,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import type { getLabels } from '@mechanization/shared-schemas';
import type { CitizenListItem } from '@/lib/api-client';
import { ACTION_TINT } from '@/lib/action-tint';
import { formatDate } from '@/lib/dates';
import { formatPhone } from '@/lib/phone';
import { cn } from '@/lib/utils';
import { buildCitizenWelcomeMessage, buildWhatsappHref } from '@/lib/whatsapp';
import { Button, buttonVariants } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { Money } from '@/components/ui/money';
import { ActionTooltip } from '@/components/ui/tooltip';

/** What the register's columns read from the page. */
export interface RegisterColumnsContext {
  base: string;
  labels: ReturnType<typeof getLabels>;
  t: ReturnType<typeof useTranslations<'citizens'>>;
  busyId: string | null;
  canWrite: boolean;
  canOpenEditor: boolean;
  canSendReference: boolean;
  municipalityName: string;
  restore: (citizen: CitizenListItem) => Promise<void>;
  setPendingArchive: (citizen: CitizenListItem) => void;
}

/**
 * «سجل المواطنين»'s columns: who, the رقم مرجعي, the file's state, how to reach them, the optional columns a desk turns
 * on, what they hold and owe, and the row's actions. Moved out of the page unchanged (PAGE-08).
 */
export function registerColumns({
  base,
  labels,
  t,
  busyId,
  canWrite,
  canOpenEditor,
  canSendReference,
  municipalityName,
  restore,
  setPendingArchive,
}: RegisterColumnsContext): ColumnDef<CitizenListItem>[] {
  return [
    {
      accessorKey: 'fullName',
      header: t('register.citizen'),
      enableHiding: false,
      meta: { label: t('register.citizen') },
      cell: ({ row }) => {
        const citizen = row.original;
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
            >
              <UserRound className="size-4" />
            </span>
            <p className="min-w-0 truncate font-medium">{citizen.fullName}</p>
          </div>
        );
      },
    },
    /*
      The reference number in a column of its own, beside the name rather
      than in small print under it: it is what a citizen reads out at the
      desk and what the portal logs in with, so it is looked up across rows —
      and a column is what the eye can run down.
    */
    {
      accessorKey: 'referenceNumber',
      header: t('register.referenceNo'),
      meta: {
        label: t('register.referenceNo'),
        cellClassName: 'whitespace-nowrap',
      },
      enableSorting: false,
      cell: ({ row }) =>
        row.original.referenceNumber ? (
          <span className="font-mono text-sm">
            <bdi dir="ltr">{row.original.referenceNumber}</bdi>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    /*
      الحالة — what used to ride on the name as badges, now a column, and
      still never hideable: an incomplete record is a fact about the person,
      not a statistic about them, and it has to reach whoever opens their file
      to bill them — including the desk that turned every optional column off
      months ago.

      Plain coloured text, no chips. «غير مقيم في البلدة» is what stops a
      clerk reading a short record's empty household fields as unfinished;
      «يتطلب مراجعة» carries how many fields are still unestablished.
    */
    {
      id: 'status',
      header: t('register.status'),
      enableHiding: false,
      enableSorting: false,
      meta: { label: t('register.status') },
      cell: ({ row }) => {
        const citizen = row.original;
        // Not a household — «غير مقيم», «تركة» or «جهة أو وقف» (0076): said on the row.
        const nonResident = Boolean(citizen.residence && citizen.residence !== 'RESIDENT');
        const review = citizen.latestStatus === 'REQUIRES_REVIEW';
        /*
          Nothing to flag is itself the answer: an active file with no review
          outstanding. Said as «نشط» — the counterpart of «معطّل», and true of
          every row that reaches here — in the same quiet shape as «لا
          متأخرات» beside it, so the flagged rows are the ones that stand out.
        */
        if (!nonResident && citizen.isActive && !review) {
          return (
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden />
              {t('register.active')}
            </span>
          );
        }
        return (
          <div className="space-y-0.5 text-sm font-medium">
            {review ? (
              <p className="flex items-center gap-1.5 text-warning">
                <FileQuestion className="size-3.5 shrink-0" aria-hidden />
                {t('register.requiresReview', { count: citizen.unestablishedFieldCount })}
              </p>
            ) : null}
            {citizen.mergedIntoId ? (
              <Link
                href={`${base}/citizens/${encodeURIComponent(citizen.mergedIntoId)}`}
                className="flex items-center gap-1.5 text-muted-foreground underline-offset-2 hover:underline"
              >
                <GitMerge className="size-3.5 shrink-0" aria-hidden />
                {t('register.mergedIntoAnotherFile')}
              </Link>
            ) : !citizen.isActive ? (
              <p className="flex items-center gap-1.5 text-muted-foreground">
                <Archive className="size-3.5 shrink-0" aria-hidden />
                {t('archived')}
              </p>
            ) : null}
            {nonResident ? (
              <p className="text-info">
                {labels.citizenResidence[citizen.residence as keyof typeof labels.citizenResidence] ??
                  citizen.residence}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'phone',
      header: t('phoneColumn'),
      meta: { label: t('phoneColumn') },
      enableSorting: false,
      cell: ({ row }) => {
        const { phone, hasNoPhone, contactPhone, matchedOnContactPhone } = row.original;
        /*
          The relative's number is shown as a relative's — never as the
          citizen's own: always on a file with no number of its own, and on
          any row the search found through it, with the tag that says so. A
          clerk who searched a number then sees it on the row it found,
          whatever else the file holds.
        */
        const relative =
          contactPhone && (!phone || matchedOnContactPhone) ? (
            <a href={`tel:${contactPhone}`} className="block text-xs text-primary hover:underline">
              {t('contactPhone')} <bdi dir="ltr">{formatPhone(contactPhone)}</bdi>
            </a>
          ) : null;
        const found = matchedOnContactPhone ? (
          <CellTag tone="primary">{t('foundByContactPhone')}</CellTag>
        ) : null;
        if (!phone && !hasNoPhone && !relative && !found) {
          return <span className="text-muted-foreground">—</span>;
        }
        return (
          <div className="space-y-0.5 text-sm">
            {phone ? (
              <a
                href={`tel:${phone}`}
                dir="ltr"
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <Phone className="size-3.5 shrink-0" aria-hidden />
                {formatPhone(phone)}
              </a>
            ) : (
              // «لا يملك رقم هاتف» is an answer, not a gap.
              <p className="text-muted-foreground">{hasNoPhone ? t('noPhone') : '—'}</p>
            )}
            {relative}
            {found}
          </div>
        );
      },
    },
    {
      accessorKey: 'whatsapp',
      header: t('register.whatsapp'),
      meta: { label: t('register.whatsapp') },
      enableSorting: false,
      cell: ({ row }) => {
        const { phone, whatsapp } = row.original;
        if (!whatsapp) return <span className="text-muted-foreground">—</span>;
        return (
          <a
            href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
          >
            <MessageCircle className="size-3.5 shrink-0" aria-hidden />
            {formatPhone(whatsapp)}
            {whatsapp === phone ? (
              <span className="text-xs text-muted-foreground">
                {t('register.sameAsPhone')}
              </span>
            ) : null}
          </a>
        );
      },
    },
    /*
      اسم الأم وشهرتها — the column a clerk turns on to tell two namesakes apart.

      Off by default like the other four: this table already shows eleven
      columns and the question it answers is asked on a specific row, not on
      every page. On when somebody is looking at «محمد خليل» twice and has to
      decide which one the visitor is.

      «—» on a household filed before migration 0044. Nobody was asked, and a
      dash is the only honest thing to print for that.
    */
    {
      accessorKey: 'motherName',
      header: t('register.motherName'),
      meta: { label: t('register.motherNameFull'), mobile: 'hide' },
      enableSorting: false,
      cell: ({ row }) =>
        row.original.motherName ? (
          <span className="text-sm">{row.original.motherName}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      accessorKey: 'identityDocNumber',
      header: t('register.idDocument'),
      meta: { label: t('register.idDocument'), mobile: 'hide' },
      enableSorting: false,
      cell: ({ row }) => {
        const { identityDocType, identityDocNumber } = row.original;
        if (!identityDocNumber) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="space-y-0.5">
            <p className="font-mono text-sm">
              <bdi dir="ltr">{identityDocNumber}</bdi>
            </p>
            {identityDocType ? (
              <p className="text-xs text-muted-foreground">
                {labels.identityDocType?.[identityDocType as never] ?? identityDocType}
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: 'residentStatus',
      header: t('register.residencyStatus'),
      meta: { label: t('register.residencyStatus'), mobile: 'hide' },
      enableSorting: false,
      cell: ({ row }) => {
        const { residentStatus } = row.original;
        if (!residentStatus) return <span className="text-muted-foreground">—</span>;
        return (
          <CellTag>
            {labels.residentStatus?.[residentStatus as never] ?? residentStatus}
          </CellTag>
        );
      },
    },
    {
      accessorKey: 'registeredAt',
      header: t('register.registrationDate'),
      meta: {
        label: t('register.registrationDate'),
        cellClassName: 'whitespace-nowrap',
        mobile: 'hide',
      },
      cell: ({ row }) => (
        <span className="text-sm">{formatDate(row.original.registeredAt)}</span>
      ),
    },
    {
      accessorKey: 'propertyCount',
      header: t('register.properties'),
      meta: { label: t('register.properties') },
      cell: ({ row }) => {
        const citizen = row.original;
        if (citizen.propertyCount === 0) {
          return (
            <span className="text-sm text-muted-foreground">
              {t('register.noProperties')}
            </span>
          );
        }
        return (
          <p className="font-medium tabular-nums">
            {t('register.propertyCount', { count: citizen.propertyCount })}
          </p>
        );
      },
    },
    {
      accessorKey: 'feesTotal',
      header: t('register.fees'),
      meta: {
        label: t('register.fees'),
        cellClassName: 'whitespace-nowrap',
      },
      cell: ({ row }) => {
        const citizen = row.original;
        if (citizen.feesTotal === 0) {
          return <span className="text-muted-foreground">—</span>;
        }
        return (
          <div className="space-y-0.5">
            <Money amount={citizen.feesTotal} className="block font-medium" />
            <p className="text-xs text-muted-foreground">
              {t('register.paid')} <Money amount={citizen.paidTotal} />
            </p>
          </div>
        );
      },
    },
    {
      accessorKey: 'overdueTotal',
      header: t('register.overdue'),
      meta: {
        label: t('register.overdue'),
        cellClassName: 'whitespace-nowrap',
      },
      cell: ({ row }) => {
        const citizen = row.original;
        if (citizen.outstandingTotal === 0) {
          return (
            <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden />
              {t('register.noArrears')}
            </span>
          );
        }

        return (
          <div className="space-y-1">
            <p
              className={cn(
                'inline-flex items-center gap-1.5 font-semibold',
                citizen.overdueTotal > 0 ? 'text-destructive' : 'text-foreground',
              )}
            >
              {citizen.overdueTotal > 0 ? (
                <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              ) : null}
              <Money
                amount={
                  citizen.overdueTotal > 0 ? citizen.overdueTotal : citizen.outstandingTotal
                }
              />
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {citizen.overdueTotal > 0 ? (
                <span>
                  {t('register.overdueCount', { count: citizen.overdueCount })}
                </span>
              ) : (
                <span>{t('register.notYetDue')}</span>
              )}
              {citizen.pendingReviewCount > 0 ? (
                <CellTag tone="warning" className="gap-1 text-xs">
                  <Clock3 className="size-3" aria-hidden />
                  {t('register.underReviewCount', { count: citizen.pendingReviewCount })}
                </CellTag>
              ) : null}
            </p>
          </div>
        );
      },
    },
    {
      id: 'actions',
      header: t('register.actions'),
      enableHiding: false,
      enableSorting: false,
      meta: { label: t('register.actions'), mobile: 'actions' },
      cell: ({ row }) => {
        const citizen = row.original;
        const busy = busyId === citizen.id;
        const waMessage = buildCitizenWelcomeMessage({
          fullName: citizen.fullName,
          gender: citizen.gender,
          referenceNumber: citizen.referenceNumber,
          municipalityName,
        });
        const waHref = canSendReference ? buildWhatsappHref(citizen.whatsapp || citizen.phone, waMessage) : null;

        return (
          <div className="flex items-center gap-1.5">
            <ActionTooltip label={t('register.viewDetailsTooltip')}>
              <Link
                href={`${base}/citizens/${citizen.id}`}
                aria-label={t('register.viewDetails')}
                className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), ACTION_TINT.view)}
              >
                <UserRound className="size-4" aria-hidden />
              </Link>
            </ActionTooltip>

            <ActionTooltip label={t('register.propertiesUnits')}>
              <Link
                href={`${base}/citizens/${citizen.id}/properties`}
                aria-label={t('register.propertiesUnits')}
                className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), ACTION_TINT.properties)}
              >
                <Building2 className="size-4" aria-hidden />
              </Link>
            </ActionTooltip>

            {waHref ? (
              <ActionTooltip label={t('register.sendReferenceTooltip')}>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('register.sendViaWhatsapp')}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), ACTION_TINT.whatsapp)}
                >
                  <MessageCircle className="size-4" aria-hidden />
                </a>
              </ActionTooltip>
            ) : null}

            {canOpenEditor && !citizen.mergedIntoId ? (
              <ActionTooltip label={t('register.editTooltip')}>
                <Link
                  href={`${base}/citizens/${citizen.id}/edit`}
                  aria-label={t('register.edit')}
                  className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), ACTION_TINT.edit)}
                >
                  <Pencil className="size-4" aria-hidden />
                </Link>
              </ActionTooltip>
            ) : null}

            {/* A merged file comes back through «التراجع عن الدمج», never by reactivation. */}
            {canWrite && !citizen.mergedIntoId ? (
              <ActionTooltip label={citizen.isActive ? t('archiveAction') : t('restoreAction')}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={citizen.isActive ? ACTION_TINT.disable : ACTION_TINT.enable}
                  aria-label={citizen.isActive ? t('archiveLabel', { name: citizen.fullName }) : t('restoreLabel', { name: citizen.fullName })}
                  disabled={busy}
                  onClick={() => (citizen.isActive ? setPendingArchive(citizen) : void restore(citizen))}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : citizen.isActive ? (
                    <Archive className="size-4" aria-hidden />
                  ) : (
                    <RotateCcw className="size-4" aria-hidden />
                  )}
                </Button>
              </ActionTooltip>
            ) : null}
          </div>
        );
      },
    },
  ];
}
