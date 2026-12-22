'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { CircleStop, Plus, Vote, X } from 'lucide-react';
import {
  HOME_POLL_OPTIONS_MAX,
  HOME_POLL_OPTIONS_MIN,
  HOME_POLL_OPTION_MAX,
  HOME_POLL_QUESTION_MAX,
  homePollSchema,
  municipalToday,
  type HomePollView,
} from '@mechanization/shared-schemas';
import { closeHomePoll, logApiError } from '@/lib/api-client';
import { formInstant, homeContentKeys, textDraft, voteShare, type HomeContentSession } from '@/lib/home-content';
import { formatMunicipalDateTime, municipalDayTime, newsName } from '@/lib/news';
import { DayTimeFields } from '@/components/admin/news/day-time-fields';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { ContentForm, LocalizedField } from './content-form';
import { ContentPanel } from './content-panel';

/** «شاركنا رأيك»: the question residents answer on Home, with its result as it comes in (D3-509). */
export function PollsPanel({ session }: { session: HomeContentSession }): React.JSX.Element {
  return (
    <ContentPanel
      session={session}
      list="polls"
      icon={Vote}
      nameOf={(poll) => poll.question}
      form={(props) => <PollForm session={session} {...props} />}
    >
      {(polls, actions) => <PollCards session={session} polls={polls} actions={actions} />}
    </ContentPanel>
  );
}

function PollCards({
  session,
  polls,
  actions,
}: {
  session: HomeContentSession;
  polls: HomePollView[];
  actions: (poll: HomePollView) => ReactNode;
}): React.JSX.Element {
  const { tenant, token, locale } = session;
  const t = useTranslations('homeContent.polls');
  const tCommon = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const [closing, setClosing] = useState<HomePollView | null>(null);

  const close = async (): Promise<void> => {
    if (!closing) return;
    try {
      await closeHomePoll(tenant, token, locale, closing.id);
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof Error ? caught.message : t('closeFailed'));
    } finally {
      void client.invalidateQueries({ queryKey: homeContentKeys.list(tenant, 'polls') });
    }
    toast.success(t('closed'));
  };

  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {polls.map((poll) => (
          <Card key={poll.id}>
            <CardHeader className="space-y-2 pb-3">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="min-w-0 break-words text-base font-semibold">
                  {newsName(poll.question, locale)}
                </CardTitle>
                <Badge variant={poll.isOpen ? 'soft-success' : 'soft-muted'} className="shrink-0">
                  {t(poll.isOpen ? 'open' : 'ended')}
                </Badge>
              </div>
              <p className="text-xs tabular-nums text-muted-foreground">
                {t(poll.isOpen ? 'endsAt' : 'endedAt', { when: formatMunicipalDateTime(poll.endsAt) })}
                {' — '}
                {t('totalVotes', { count: poll.totalVotes })}
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="space-y-3">
                {poll.options.map((option) => {
                  const share = voteShare(option.votes, poll.totalVotes);
                  return (
                    <li key={option.id} className="space-y-1.5 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 break-words">{newsName(option.label, locale)}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {t('votes', { count: option.votes })} · <bdi dir="ltr">{share}%</bdi>
                        </span>
                      </div>
                      {/* The figures are written beside it, so the bar is drawing only. */}
                      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center justify-end gap-1 border-t pt-3">
                {poll.isOpen ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="!w-auto"
                    aria-label={t('closeNamed', { name: newsName(poll.question, locale) })}
                    onClick={() => setClosing(poll)}
                  >
                    <CircleStop className="size-4" aria-hidden />
                    {t('close')}
                  </Button>
                ) : null}
                {actions(poll)}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <ConfirmDialog
        open={closing !== null}
        onOpenChange={(open) => (open ? undefined : setClosing(null))}
        destructive={false}
        title={t('closeTitle', { name: closing ? newsName(closing.question, locale) : '' })}
        description={t('closeBody')}
        confirmLabel={t('close')}
        cancelLabel={tCommon('cancel')}
        busyLabel={t('closing')}
        onConfirm={close}
      />
    </>
  );
}

function PollForm({
  session,
  editing,
  items,
  onClose,
}: {
  session: HomeContentSession;
  editing: HomePollView | null;
  items: readonly HomePollView[];
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('homeContent.polls');
  const [question, setQuestion] = useState(() => textDraft(editing?.question));
  const [options, setOptions] = useState(() =>
    editing ? editing.options.map((option) => textDraft(option.label)) : [textDraft(), textDraft()],
  );
  const [ends, setEnds] = useState(() => (editing ? municipalDayTime(editing.endsAt) : { day: '', time: '' }));
  // Day3ati keeps the answers of a poll as they are once someone has voted; the question and the end may still change.
  // Read from the list as it is now, which a refused save reads again: a first vote locks an open form, and the
  // answers sent become the ones on file, while the question and the end typed here stay.
  const current = (editing && items.find((poll) => poll.id === editing.id)) ?? editing;
  const locked = current !== null && current.totalVotes > 0;
  const answers = locked ? current.options.map((option) => textDraft(option.label)) : options;

  // An end that is past is refused, unless it is the one a closed poll already had.
  const schema = homePollSchema.refine(
    (poll) => poll.endsAt === editing?.endsAt || Date.parse(poll.endsAt) > Date.now(),
    { path: ['endsAt'], params: { problem: 'endInPast' } },
  );

  return (
    <ContentForm
      session={session}
      list="polls"
      id={editing?.id ?? null}
      title={t(editing ? 'editTitle' : 'add')}
      success={t(editing ? 'saved' : 'added')}
      schema={schema}
      fields={['question', ...answers.map((_, index) => `options.${index}`), 'options', 'endsAt']}
      input={{ question, options: answers, endsAt: formInstant(ends, editing?.endsAt) }}
      onClose={onClose}
    >
      {(form) => (
        <>
          <LocalizedField
            form={form}
            path="question"
            label={t('fields.question')}
            value={question}
            max={HOME_POLL_QUESTION_MAX}
            onChange={setQuestion}
            multiline
          />
          {locked ? <Alert variant="info">{t('answersLocked')}</Alert> : null}
          {answers.map((option, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <LocalizedField
                  form={form}
                  path={`options.${index}`}
                  label={t('fields.answer', { n: index + 1 })}
                  value={option}
                  max={HOME_POLL_OPTION_MAX}
                  disabled={locked}
                  onChange={(next) => setOptions((current) => current.map((kept, at) => (at === index ? next : kept)))}
                />
              </div>
              {!locked && answers.length > HOME_POLL_OPTIONS_MIN ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={form.busy}
                  aria-label={t('removeAnswer', { n: index + 1 })}
                  title={t('removeAnswer', { n: index + 1 })}
                  onClick={() => setOptions((current) => current.filter((_, at) => at !== index))}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              ) : null}
            </div>
          ))}
          {form.errorOf('options') ? (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1 text-xs text-destructive">
              {form.errorOf('options')}
            </p>
          ) : null}
          {!locked && answers.length < HOME_POLL_OPTIONS_MAX ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={form.busy}
              onClick={() => setOptions((current) => [...current, textDraft()])}
            >
              <Plus className="size-4" aria-hidden />
              {t('addAnswer')}
            </Button>
          ) : null}
          <DayTimeFields
            idPrefix="home-content-ends"
            locale={session.locale}
            day={ends.day}
            time={ends.time}
            dayLabel={t('fields.endDay')}
            timeLabel={t('fields.endTime')}
            error={form.errorOf('endsAt')}
            minDay={municipalToday()}
            disabled={form.busy}
            onDay={(day) => setEnds((current) => ({ ...current, day }))}
            onTime={(time) => setEnds((current) => ({ ...current, time }))}
          />
        </>
      )}
    </ContentForm>
  );
}
