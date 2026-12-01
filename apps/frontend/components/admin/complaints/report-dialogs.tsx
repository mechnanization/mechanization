'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  COMPLAINT_PRIORITY,
  COMPLAINT_REPLY_MAX,
  COMPLAINT_TITLE_MAX,
  assignComplaintSchema,
  changeComplaintStatusSchema,
  editComplaintSchema,
  getLabels,
  type ComplaintCategoryView,
  type ComplaintPriority,
  type ComplaintReportDetail,
  type ComplaintStatusView,
  type ComplaintTeamView,
} from '@mechanization/shared-schemas';
import { assignComplaint, changeComplaintStatus, editComplaint } from '@/lib/api-client';
import {
  complaintFieldErrors,
  complaintText,
  inProgressOrder,
  useApplyReport,
  useComplaintFieldWording,
  useComplaintWrite,
} from '@/lib/complaints';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

/** Radix refuses an empty item value: «none» is said with this and read back as null. */
const NONE = '__none__';

interface DialogProps {
  tenant: string;
  token: string;
  locale: string;
  report: ComplaintReportDetail;
  onClose: () => void;
}

/** The frame every report dialog shares: the form, its refusal, and cancel beside save. */
function ActDialog({
  title,
  description,
  busy,
  failure,
  submitLabel,
  submitDisabled,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  busy: boolean;
  failure: string | null;
  submitLabel: string;
  submitDisabled?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations('complaints.report.dialogs');
  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <DialogContent className="max-w-md" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {children}
          {failure ? (
            <Alert variant="destructive" live="alert">
              {failure}
            </Alert>
          ) : null}
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={busy || submitDisabled} className="w-full sm:w-auto">
              {busy ? t('saving') : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * «تغيير الحالة» (D3-430): any active status but the current one, with an optional
 * message the resident reads. Day3ati notifies them of the change.
 */
export function StatusDialog({
  tenant,
  token,
  locale,
  report,
  statuses,
  onClose,
}: DialogProps & { statuses: readonly ComplaintStatusView[] }) {
  const t = useTranslations('complaints.report.statusDialog');
  const labels = getLabels(locale);
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const write = useComplaintWrite(t('failed'));
  const [statusId, setStatusId] = useState('');
  const [reply, setReply] = useState('');
  const choices = inProgressOrder(
    statuses.filter((status) => status.retiredAt === null && status.id !== report.status.id),
  );

  const save = async (): Promise<void> => {
    const parsed = changeComplaintStatusSchema.safeParse({ statusId, publicReply: reply });
    if (!parsed.success) return;
    const done = await write.run(async () => {
      await apply(await changeComplaintStatus(tenant, token, locale, report.id, parsed.data));
    });
    if (done) {
      toast.success(t('saved'));
      onClose();
    }
  };

  return (
    <ActDialog
      title={t('title')}
      description={t('description')}
      busy={write.busy}
      failure={write.failure}
      submitLabel={t('save')}
      submitDisabled={statusId === ''}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <Field htmlFor="complaint-status" label={t('status')} required>
        <Select value={statusId} onValueChange={setStatusId} disabled={write.busy}>
          <SelectTrigger id="complaint-status">
            <SelectValue placeholder={t('choose')} />
          </SelectTrigger>
          <SelectContent>
            {choices.map((status) => (
              <SelectItem key={status.id} value={status.id}>
                {complaintText(status.name, locale)}
                <span className="ms-2 text-xs text-muted-foreground">{labels.complaintStage[status.stage]}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field htmlFor="complaint-status-reply" label={t('reply')}>
        <Textarea
          id="complaint-status-reply"
          value={reply}
          maxLength={COMPLAINT_REPLY_MAX}
          disabled={write.busy}
          placeholder={t('replyPlaceholder')}
          onChange={(event) => setReply(event.target.value)}
          className="min-h-24"
        />
      </Field>
    </ActDialog>
  );
}

/** «إسناد» (D3-431): a team, then optionally one of its members; «بدون فريق» takes the report off every team. */
export function AssignDialog({
  tenant,
  token,
  locale,
  report,
  teams,
  onClose,
}: DialogProps & { teams: readonly ComplaintTeamView[] }) {
  const t = useTranslations('complaints.report.assignDialog');
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const write = useComplaintWrite(t('failed'));
  const [teamId, setTeamId] = useState(report.team?.id ?? NONE);
  const [userId, setUserId] = useState(report.assignee?.id ?? NONE);

  // Switched-off teams take no new report; the one it is on stays listed so the choice reads true.
  const choices = teams.filter((team) => team.isActive || team.id === report.team?.id);
  const members = teams.find((team) => team.id === teamId)?.members ?? [];
  const memberValue = members.some((member) => member.userId === userId) ? userId : NONE;

  const save = async (): Promise<void> => {
    const parsed = assignComplaintSchema.safeParse({
      teamId: teamId === NONE ? null : teamId,
      userId: teamId === NONE || memberValue === NONE ? null : memberValue,
    });
    if (!parsed.success) return;
    const done = await write.run(async () => {
      await apply(await assignComplaint(tenant, token, locale, report.id, parsed.data));
    });
    if (done) {
      toast.success(t('saved'));
      onClose();
    }
  };

  return (
    <ActDialog
      title={t('title')}
      busy={write.busy}
      failure={write.failure}
      submitLabel={t('save')}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <Field htmlFor="complaint-team" label={t('team')} required>
        <Select
          value={teamId}
          disabled={write.busy}
          onValueChange={(next) => {
            setTeamId(next);
            // A member belongs to their team: another team starts with no one.
            setUserId(NONE);
          }}
        >
          <SelectTrigger id="complaint-team">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t('noTeam')}</SelectItem>
            {choices.map((team) => (
              <SelectItem key={team.id} value={team.id}>
                {complaintText(team.name, locale)}
                {team.isActive ? null : <span className="ms-2 text-xs text-muted-foreground">{t('inactive')}</span>}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {teamId === NONE ? null : (
        <Field htmlFor="complaint-assignee" label={t('person')}>
          <Select value={memberValue} onValueChange={setUserId} disabled={write.busy}>
            <SelectTrigger id="complaint-assignee">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t('noPerson')}</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.displayName ?? t('unnamed')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </ActDialog>
  );
}

/** «تعديل» (D3-432): the title, the problem type and the priority. The description and photo are the resident's. */
export function EditDialog({
  tenant,
  token,
  locale,
  report,
  categories,
  onClose,
}: DialogProps & { categories: readonly ComplaintCategoryView[] }) {
  const t = useTranslations('complaints.report.editDialog');
  const labels = getLabels(locale);
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const write = useComplaintWrite(t('failed'));
  const wording = useComplaintFieldWording();
  const [title, setTitle] = useState(report.title);
  const [categoryId, setCategoryId] = useState(report.category.id);
  const [priority, setPriority] = useState<ComplaintPriority>(report.priority);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A switched-off type takes no new report; the report's own stays listed.
  const choices = categories.filter((category) => category.isActive || category.id === report.category.id);

  const save = async (): Promise<void> => {
    const parsed = editComplaintSchema.safeParse({ title, categoryId, priority });
    if (!parsed.success) {
      setErrors({ title: t('titleRequired') });
      return;
    }
    setErrors({});
    const done = await write.run(
      async () => {
        await apply(await editComplaint(tenant, token, locale, report.id, parsed.data));
      },
      (caught) => {
        const fields = complaintFieldErrors(caught, wording);
        if (!fields.title && !fields.categoryId && !fields.priority) return false;
        setErrors(fields);
        return true;
      },
    );
    if (done) {
      toast.success(t('saved'));
      onClose();
    }
  };

  return (
    <ActDialog
      title={t('title')}
      busy={write.busy}
      failure={write.failure}
      submitLabel={t('save')}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <Field htmlFor="complaint-title" label={t('reportTitle')} error={errors.title || undefined} required>
        <Input
          id="complaint-title"
          value={title}
          maxLength={COMPLAINT_TITLE_MAX}
          invalid={Boolean(errors.title)}
          disabled={write.busy}
          onChange={(event) => {
            setTitle(event.target.value);
            setErrors({});
          }}
        />
      </Field>
      <Field htmlFor="complaint-category" label={t('category')} error={errors.categoryId || undefined} required>
        <Select value={categoryId} onValueChange={setCategoryId} disabled={write.busy}>
          <SelectTrigger id="complaint-category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {complaintText(category.name, locale)}
              </SelectItem>
            ))}
            {choices.some((category) => category.id === report.category.id) ? null : (
              <SelectItem value={report.category.id}>{complaintText(report.category.name, locale)}</SelectItem>
            )}
          </SelectContent>
        </Select>
      </Field>
      <Field htmlFor="complaint-priority" label={t('priority')} error={errors.priority || undefined} required>
        <Select value={priority} onValueChange={(next) => setPriority(next as ComplaintPriority)} disabled={write.busy}>
          <SelectTrigger id="complaint-priority">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {COMPLAINT_PRIORITY.map((value) => (
              <SelectItem key={value} value={value}>
                {labels.complaintPriority[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </ActDialog>
  );
}
