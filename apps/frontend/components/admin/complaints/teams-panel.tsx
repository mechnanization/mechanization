'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Power, PowerOff, UserMinus, UserPlus, UsersRound } from 'lucide-react';
import {
  COMPLAINT_NAME_MAX,
  complaintTeamSchema,
  type ComplaintOfficer,
  type ComplaintTeamMember,
  type ComplaintTeamView,
} from '@mechanization/shared-schemas';
import {
  addComplaintTeamMember,
  createComplaintTeam,
  logApiError,
  removeComplaintTeamMember,
  updateComplaintTeam,
} from '@/lib/api-client';
import {
  complaintKeys,
  complaintText,
  teamInputOf,
  useComplaintOfficers,
  useComplaintTeams,
  useComplaintWrite,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

/**
 * The teams reports go to (D3-403) and who is in them. A member is a staff
 * account switched on to handle complaints, which Day3ati names by its own id.
 * A team is switched off, never deleted: it takes no new report.
 */
export function TeamsPanel({
  tenant,
  base,
  token,
  locale,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
}) {
  const t = useTranslations('complaints.settings.teams');
  const tCommon = useTranslations('common');
  const teams = useComplaintTeams(tenant, base, token, { locale, errorMessage: t('loadError') });
  const officers = useComplaintOfficers(tenant, base, token, t('officersError'));
  const [dialog, setDialog] = useState<{ editing: ComplaintTeamView | null } | null>(null);

  const view = readView(teams.data, teams.error);
  if (view.state === 'loading') return <LoadingState />;
  if (view.state === 'failed') {
    return (
      <ErrorState
        title={t('loadErrorTitle')}
        description={teams.refusal ?? view.error}
        offline={teams.offline}
        onRetry={teams.refetch}
      />
    );
  }
  const waiting = (officers.data ?? []).filter((officer) => officer.isActive && !officer.day3atiUserId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t('intro')}</p>
        <Button onClick={() => setDialog({ editing: null })}>
          <Plus className="size-4" aria-hidden />
          {t('add')}
        </Button>
      </div>
      {view.refreshFailed ? (
        <RefreshFailedAlert message={teams.refusal ?? view.refreshFailed} onRetry={teams.refetch} />
      ) : null}
      {officers.error && !officers.data ? (
        <Alert variant="warning" live="status">
          {officers.refusal ?? officers.error}
        </Alert>
      ) : null}
      {waiting.length > 0 ? (
        <Alert variant="info">
          {t('waiting', { names: waiting.map((officer) => officer.fullName).join(tCommon('listSeparator')) })}
        </Alert>
      ) : null}

      {view.data.length === 0 ? (
        <EmptyState icon={UsersRound} title={t('empty')} description={t('emptyHint')} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {view.data.map((team) => (
            <TeamCard
              key={team.id}
              tenant={tenant}
              token={token}
              locale={locale}
              team={team}
              officers={officers.data ?? []}
              onEdit={() => setDialog({ editing: team })}
            />
          ))}
        </div>
      )}
      {dialog ? (
        <TeamDialog tenant={tenant} token={token} locale={locale} editing={dialog.editing} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
}

function TeamCard({
  tenant,
  token,
  locale,
  team,
  officers,
  onEdit,
}: {
  tenant: string;
  token: string;
  locale: string;
  team: ComplaintTeamView;
  officers: readonly ComplaintOfficer[];
  onEdit: () => void;
}) {
  const t = useTranslations('complaints.settings.teams');
  const toast = useToast();
  const client = useQueryClient();
  const add = useComplaintWrite(t('actionFailed'));
  const [adding, setAdding] = useState('');
  const [removing, setRemoving] = useState<ComplaintTeamMember | null>(null);
  const [switching, setSwitching] = useState(false);
  const name = complaintText(team.name, locale);
  const officerName = new Map(officers.map((officer) => [officer.day3atiUserId, officer.fullName]));
  const memberName = (member: ComplaintTeamMember): string =>
    officerName.get(member.userId) ?? member.displayName ?? t('unnamed');
  const inTeam = new Set(team.members.map((member) => member.userId));
  // Only an account Day3ati has accepted has an id to be put in a team by.
  const candidates = officers.filter(
    (officer) => officer.isActive && officer.day3atiUserId && !inTeam.has(officer.day3atiUserId),
  );
  const reload = () => client.invalidateQueries({ queryKey: complaintKeys.teams(tenant) });

  const addMember = (): void => {
    if (!adding) return;
    void add.run(async () => {
      await addComplaintTeamMember(tenant, token, locale, team.id, adding);
      setAdding('');
      toast.success(t('added'));
      await reload();
    });
  };

  const removeMember = async (): Promise<void> => {
    if (!removing) return;
    try {
      await removeComplaintTeamMember(tenant, token, locale, team.id, removing.userId);
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof Error ? caught.message : t('actionFailed'));
    }
    toast.success(t('removed'));
    await reload();
  };

  const flip = async (): Promise<void> => {
    try {
      await updateComplaintTeam(tenant, token, locale, team.id, teamInputOf(team, { isActive: !team.isActive }));
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof Error ? caught.message : t('actionFailed'));
    }
    toast.success(t(team.isActive ? 'switchedOff' : 'switchedOn'));
    await reload();
  };

  const selectId = `complaint-team-add-${team.id}`;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-2 space-y-0 pb-3">
        <CardTitle className="min-w-0 flex-1 break-words text-base font-semibold">{name}</CardTitle>
        {team.isActive ? null : <Badge variant="soft-muted">{t('inactive')}</Badge>}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('editNamed', { name })}
          title={t('editNamed', { name })}
          onClick={onEdit}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(team.isActive ? 'switchOffNamed' : 'switchOnNamed', { name })}
          title={t(team.isActive ? 'switchOffNamed' : 'switchOnNamed', { name })}
          onClick={() => setSwitching(true)}
        >
          {team.isActive ? <PowerOff className="size-4" aria-hidden /> : <Power className="size-4" aria-hidden />}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {team.members.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noMembers')}</p>
        ) : (
          <ul className="divide-y">
            {team.members.map((member) => (
              <li key={member.userId} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <span className="min-w-0 break-words text-sm">{memberName(member)}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('removeNamed', { name: memberName(member) })}
                  title={t('removeNamed', { name: memberName(member) })}
                  onClick={() => setRemoving(member)}
                >
                  <UserMinus className="size-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {add.failure ? (
          <Alert variant="destructive" live="alert">
            {add.failure}
          </Alert>
        ) : null}
        {candidates.length > 0 ? (
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field htmlFor={selectId} label={t('addMember')}>
                <Select value={adding} onValueChange={setAdding} disabled={add.busy}>
                  <SelectTrigger id={selectId}>
                    <SelectValue placeholder={t('choose')} />
                  </SelectTrigger>
                  <SelectContent>
                    {candidates.map((officer) => (
                      <SelectItem key={officer.staffId} value={officer.day3atiUserId!}>
                        {officer.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Button variant="outline" onClick={addMember} disabled={!adding || add.busy}>
              <UserPlus className="size-4" aria-hidden />
              {t('addButton')}
            </Button>
          </div>
        ) : null}
      </CardContent>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? undefined : setRemoving(null))}
        title={t('removeTitle', { name: removing ? memberName(removing) : '' })}
        description={t('removeDescription', { team: name })}
        confirmLabel={t('removeConfirm')}
        cancelLabel={t('cancel')}
        busyLabel={t('working')}
        onConfirm={removeMember}
      />
      <ConfirmDialog
        open={switching}
        onOpenChange={setSwitching}
        title={t(team.isActive ? 'switchOffTitle' : 'switchOnTitle', { name })}
        description={t(team.isActive ? 'switchOffDescription' : 'switchOnDescription')}
        destructive={team.isActive}
        confirmLabel={t(team.isActive ? 'switchOff' : 'switchOn')}
        cancelLabel={t('cancel')}
        busyLabel={t('working')}
        onConfirm={flip}
      />
    </Card>
  );
}

function TeamDialog({
  tenant,
  token,
  locale,
  editing,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  editing: ComplaintTeamView | null;
  onClose: () => void;
}) {
  const t = useTranslations('complaints.settings.teams.dialog');
  const toast = useToast();
  const client = useQueryClient();
  const write = useComplaintWrite(t('failed'));
  const [form, setForm] = useState({
    nameAr: editing?.name.ar ?? '',
    nameEn: editing?.name.en ?? '',
    nameFr: editing?.name.fr ?? '',
  });
  const [nameError, setNameError] = useState('');

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const parsed = complaintTeamSchema.safeParse({ ...form, isActive: editing?.isActive ?? true });
    if (!parsed.success) {
      setNameError(t(form.nameAr.trim() === '' ? 'nameRequired' : 'tooLong'));
      document.getElementById('complaint-team-nameAr')?.focus();
      return;
    }
    setNameError('');
    const done = await write.run(async () => {
      if (editing) await updateComplaintTeam(tenant, token, locale, editing.id, parsed.data);
      else await createComplaintTeam(tenant, token, locale, parsed.data);
      await client.invalidateQueries({ queryKey: complaintKeys.teams(tenant) });
    });
    if (done) {
      toast.success(t(editing ? 'saved' : 'added'));
      onClose();
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open || write.busy ? undefined : onClose())}>
      <DialogContent className="max-w-md" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t(editing ? 'editTitle' : 'addTitle')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={save}>
          {(['nameAr', 'nameEn', 'nameFr'] as const).map((field) => (
            <Field
              key={field}
              htmlFor={`complaint-team-${field}`}
              label={t(field)}
              error={field === 'nameAr' ? nameError || undefined : undefined}
              required={field === 'nameAr'}
            >
              <Input
                id={`complaint-team-${field}`}
                dir={field === 'nameAr' ? undefined : 'ltr'}
                value={form[field]}
                maxLength={COMPLAINT_NAME_MAX}
                invalid={field === 'nameAr' && Boolean(nameError)}
                disabled={write.busy}
                onChange={(event) => {
                  setForm((current) => ({ ...current, [field]: event.target.value }));
                  if (field === 'nameAr') setNameError('');
                }}
              />
            </Field>
          ))}
          {write.failure ? (
            <Alert variant="destructive" live="alert">
              {write.failure}
            </Alert>
          ) : null}
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={write.busy} className="w-full sm:w-auto">
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={write.busy} className="w-full sm:w-auto">
              {write.busy ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
