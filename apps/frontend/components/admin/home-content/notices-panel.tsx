'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { BellRing, Droplets, Info, TrafficCone, Zap, type LucideIcon } from 'lucide-react';
import {
  HOME_NOTICE_DETAIL_MAX,
  HOME_NOTICE_KIND,
  HOME_NOTICE_TITLE_MAX,
  homeNoticeSchema,
  type HomeNoticeKind,
  type HomeNoticeView,
} from '@mechanization/shared-schemas';
import { formInstant, isBlank, nextNoticeChange, noticeState, textDraft, type HomeContentSession } from '@/lib/home-content';
import { formatMunicipalDateTime, municipalDayTime, newsName } from '@/lib/news';
import { useTableLabels } from '@/lib/use-table-labels';
import { DayTimeFields } from '@/components/admin/news/day-time-fields';
import { Badge } from '@/components/ui/badge';
import { CellTag } from '@/components/ui/cell-tag';
import { DataTable } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ContentForm, LocalizedField } from './content-form';
import { ContentPanel } from './content-panel';

const KIND_ICON: Record<HomeNoticeKind, LucideIcon> = {
  water: Droplets,
  electricity: Zap,
  road: TrafficCone,
  other: Info,
};
const STATE_VARIANT = {
  shown: 'soft-success',
  upcoming: 'soft-info',
  ended: 'soft-muted',
  replaced: 'soft-warning',
} as const;

/** Urgent notices: the strip on top of the residents' Home while the water or a road is off (D3-496). */
export function NoticesPanel({ session }: { session: HomeContentSession }): React.JSX.Element {
  return (
    <ContentPanel
      session={session}
      list="notices"
      icon={BellRing}
      nameOf={(notice) => notice.title}
      refreshAt={(notices) => nextNoticeChange(notices)}
      form={(props) => <NoticeForm session={session} {...props} />}
    >
      {(notices, actions) => <NoticesTable notices={notices} actions={actions} locale={session.locale} />}
    </ContentPanel>
  );
}

function NoticesTable({
  notices,
  actions,
  locale,
}: {
  notices: HomeNoticeView[];
  actions: (notice: HomeNoticeView) => ReactNode;
  locale: string;
}): React.JSX.Element {
  const t = useTranslations('homeContent.notices');
  const tCommon = useTranslations('common');
  const labels = useTableLabels();

  const columns: ColumnDef<HomeNoticeView>[] = [
    {
      id: 'title',
      header: t('columns.title'),
      meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
      cell: ({ row: { original: notice } }) => (
        <div className="min-w-0 space-y-0.5">
          <p className="break-words font-medium">{newsName(notice.title, locale)}</p>
          {notice.detail ? (
            <p className="break-words text-xs font-normal text-muted-foreground">{newsName(notice.detail, locale)}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'kind',
      header: t('columns.kind'),
      cell: ({ row: { original: notice } }) => {
        const Icon = KIND_ICON[notice.kind];
        return (
          <CellTag>
            <Icon className="size-4" aria-hidden />
            {t(`kinds.${notice.kind}`)}
          </CellTag>
        );
      },
    },
    {
      id: 'window',
      header: t('columns.window'),
      cell: ({ row: { original: notice } }) => (
        <div className="space-y-0.5 tabular-nums">
          <p>{t('from', { when: formatMunicipalDateTime(notice.startsAt) })}</p>
          <p>{t('until', { when: formatMunicipalDateTime(notice.endsAt) })}</p>
        </div>
      ),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: ({ row: { original: notice } }) => {
        const state = noticeState(notice);
        return <Badge variant={STATE_VARIANT[state]}>{t(`states.${state}`)}</Badge>;
      },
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
      data={notices}
      labels={labels}
      getRowId={(notice) => notice.id}
      searchable={false}
      sortable={false}
      paginated={false}
    />
  );
}

function NoticeForm({
  session,
  editing,
  onClose,
}: {
  session: HomeContentSession;
  editing: HomeNoticeView | null;
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('homeContent.notices');
  const [kind, setKind] = useState<string>(editing?.kind ?? '');
  const [title, setTitle] = useState(() => textDraft(editing?.title));
  const [detail, setDetail] = useState(() => textDraft(editing?.detail));
  // A new notice starts now, which is what «عاجل» means; when it ends is a decision, so that is asked.
  const [starts, setStarts] = useState(() => municipalDayTime(editing?.startsAt ?? new Date().toISOString()));
  const [ends, setEnds] = useState(() => (editing ? municipalDayTime(editing.endsAt) : { day: '', time: '' }));

  return (
    <ContentForm
      session={session}
      list="notices"
      id={editing?.id ?? null}
      title={t(editing ? 'editTitle' : 'add')}
      success={t(editing ? 'saved' : 'added')}
      schema={homeNoticeSchema}
      fields={['kind', 'title', 'detail', 'startsAt', 'endsAt']}
      input={{
        kind,
        title,
        detail: isBlank(detail) ? null : detail,
        startsAt: formInstant(starts, editing?.startsAt),
        endsAt: formInstant(ends, editing?.endsAt),
      }}
      onClose={onClose}
    >
      {(form) => (
        <>
          <Field htmlFor="home-content-kind" label={t('fields.kind')} error={form.errorOf('kind')} required>
            <Select value={kind} onValueChange={setKind} disabled={form.busy}>
              <SelectTrigger id="home-content-kind" aria-invalid={form.errorOf('kind') ? true : undefined}>
                <SelectValue placeholder={t('fields.kindPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {HOME_NOTICE_KIND.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`kinds.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <LocalizedField
            form={form}
            path="title"
            label={t('fields.title')}
            value={title}
            max={HOME_NOTICE_TITLE_MAX}
            onChange={setTitle}
          />
          <LocalizedField
            form={form}
            path="detail"
            label={t('fields.detail')}
            value={detail}
            max={HOME_NOTICE_DETAIL_MAX}
            onChange={setDetail}
            optional
            multiline
          />
          <DayTimeFields
            idPrefix="home-content-starts"
            locale={session.locale}
            day={starts.day}
            time={starts.time}
            dayLabel={t('fields.startDay')}
            timeLabel={t('fields.startTime')}
            error={form.errorOf('startsAt')}
            disabled={form.busy}
            onDay={(day) => setStarts((current) => ({ ...current, day }))}
            onTime={(time) => setStarts((current) => ({ ...current, time }))}
          />
          <DayTimeFields
            idPrefix="home-content-ends"
            locale={session.locale}
            day={ends.day}
            time={ends.time}
            dayLabel={t('fields.endDay')}
            timeLabel={t('fields.endTime')}
            error={form.errorOf('endsAt')}
            minDay={starts.day || undefined}
            disabled={form.busy}
            onDay={(day) => setEnds((current) => ({ ...current, day }))}
            onTime={(time) => setEnds((current) => ({ ...current, time }))}
          />
        </>
      )}
    </ContentForm>
  );
}
