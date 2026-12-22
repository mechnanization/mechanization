'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Phone } from 'lucide-react';
import {
  USEFUL_NUMBER_LABEL_MAX,
  USEFUL_NUMBER_MAX,
  normalizeDigits,
  usefulNumberSchema,
  type UsefulNumberView,
} from '@mechanization/shared-schemas';
import { nextSortOrder, textDraft, type HomeContentSession } from '@/lib/home-content';
import { newsName } from '@/lib/news';
import { useTableLabels } from '@/lib/use-table-labels';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ContentForm, LocalizedField } from './content-form';
import { ContentPanel } from './content-panel';

/** Useful numbers: the phone numbers residents find on Home, the smallest order first (D3-503). */
export function NumbersPanel({ session }: { session: HomeContentSession }): React.JSX.Element {
  return (
    <ContentPanel
      session={session}
      list="useful-numbers"
      icon={Phone}
      nameOf={(number) => number.label}
      form={(props) => <NumberForm session={session} {...props} />}
    >
      {(numbers, actions) => <NumbersTable numbers={numbers} actions={actions} locale={session.locale} />}
    </ContentPanel>
  );
}

function NumbersTable({
  numbers,
  actions,
  locale,
}: {
  numbers: UsefulNumberView[];
  actions: (number: UsefulNumberView) => ReactNode;
  locale: string;
}): React.JSX.Element {
  const t = useTranslations('homeContent.useful-numbers');
  const tCommon = useTranslations('common');
  const labels = useTableLabels();

  const columns: ColumnDef<UsefulNumberView>[] = [
    {
      id: 'label',
      header: t('columns.label'),
      meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
      cell: ({ row }) => <span className="break-words font-medium">{newsName(row.original.label, locale)}</span>,
    },
    {
      id: 'number',
      header: t('columns.number'),
      cell: ({ row }) => (
        <span dir="ltr" className="tabular-nums">
          {row.original.number}
        </span>
      ),
    },
    {
      id: 'sortOrder',
      header: t('columns.sortOrder'),
      cell: ({ row }) => <span className="tabular-nums">{row.original.sortOrder}</span>,
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: ({ row }) => (
        <Badge variant={row.original.isActive ? 'soft-success' : 'soft-muted'}>
          {t(row.original.isActive ? 'shown' : 'hidden')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: tCommon('actions'),
      meta: { align: 'end', mobile: 'actions' },
      cell: ({ row }) => actions(row.original),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={[...numbers].sort((a, b) => a.sortOrder - b.sortOrder)}
      labels={labels}
      getRowId={(number) => number.id}
      searchable={false}
      sortable={false}
      paginated={false}
    />
  );
}

function NumberForm({
  session,
  editing,
  items,
  onClose,
}: {
  session: HomeContentSession;
  editing: UsefulNumberView | null;
  items: readonly UsefulNumberView[];
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('homeContent.useful-numbers');
  const [label, setLabel] = useState(() => textDraft(editing?.label));
  const [number, setNumber] = useState(editing?.number ?? '');
  const [sortOrder, setSortOrder] = useState(() => String(editing?.sortOrder ?? nextSortOrder(items)));
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);

  return (
    <ContentForm
      session={session}
      list="useful-numbers"
      id={editing?.id ?? null}
      title={t(editing ? 'editTitle' : 'add')}
      success={t(editing ? 'saved' : 'added')}
      schema={usefulNumberSchema}
      fields={['label', 'number', 'sortOrder']}
      input={{ label, number, sortOrder: /^-?\d+$/.test(sortOrder) ? Number(sortOrder) : null, isActive }}
      onClose={onClose}
    >
      {(form) => (
        <>
          <LocalizedField
            form={form}
            path="label"
            label={t('fields.label')}
            value={label}
            max={USEFUL_NUMBER_LABEL_MAX}
            onChange={setLabel}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="home-content-number" label={t('fields.number')} error={form.errorOf('number')} required>
              <Input
                id="home-content-number"
                type="tel"
                dir="ltr"
                value={number}
                maxLength={USEFUL_NUMBER_MAX}
                invalid={Boolean(form.errorOf('number'))}
                disabled={form.busy}
                onChange={(event) => setNumber(event.target.value)}
              />
            </Field>
            <Field htmlFor="home-content-order" label={t('fields.sortOrder')} error={form.errorOf('sortOrder')} required>
              <Input
                id="home-content-order"
                dir="ltr"
                inputMode="numeric"
                value={sortOrder}
                maxLength={11}
                invalid={Boolean(form.errorOf('sortOrder'))}
                disabled={form.busy}
                // Day3ati keeps negatives too: a leading minus stays.
                onChange={(event) => setSortOrder(normalizeDigits(event.target.value).replace(/(?!^-)\D/g, ''))}
              />
            </Field>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Checkbox checked={isActive} disabled={form.busy} onCheckedChange={(on) => setIsActive(on === true)} />
            <span>{t('fields.isActive')}</span>
          </label>
        </>
      )}
    </ContentForm>
  );
}
