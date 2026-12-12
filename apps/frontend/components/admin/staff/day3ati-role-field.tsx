'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { RefreshCw } from 'lucide-react';
import { day3atiText, type Day3atiRoleOption, type Day3atiRolesAnswer } from '@mechanization/shared-schemas';
import {
  day3atiBlock,
  day3atiChange,
  day3atiProblem,
  screensOpenedBy,
  type Day3atiChoice,
} from '@/lib/day3ati-roles';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * «حساب دعيتي» in the staff form (decision of 2026-12-02): whether this staff
 * member also works in the residents' app, and in which of the roles Day3ati lets
 * this municipality give. Unticked, the account is the municipality's alone.
 *
 * The roles are Day3ati's own list (`GET staff/day3ati-roles`), in the page's
 * language; the picker never offers a key Day3ati did not list, and says why when
 * it cannot offer any. An account being edited keeps a role Day3ati no longer
 * lists until the administrator picks another or unticks the box.
 */
export function Day3atiRoleField({
  choice,
  onChange,
  staffRole,
  answer,
  loading,
  failed,
  onRetry,
  editingRole,
  isEditing,
  disabled,
  showErrors,
  locale,
}: {
  choice: Day3atiChoice;
  onChange: (next: Day3atiChoice) => void;
  staffRole: string;
  answer: Day3atiRolesAnswer | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** The role the account holds now (an edit), or null. */
  editingRole: string | null | undefined;
  isEditing: boolean;
  disabled: boolean;
  /** The save was pressed: say what is missing. */
  showErrors: boolean;
  locale: string;
}) {
  const t = useTranslations('staff.day3ati');
  const hintId = useId();
  const roleId = useId();

  const block = day3atiBlock({ staffRole, answer, loading, failed });
  const roles: Day3atiRoleOption[] = answer?.roles ?? [];
  // A role the account holds that Day3ati no longer lists stays selectable, named by its key, so an edit
  // of something else never takes it away unasked.
  const heldButGone = Boolean(editingRole) && !roles.some((role) => role.key === editingRole);
  // An account that holds a role may always be unticked, whatever Day3ati answers; a new tick needs the list.
  const mayTick = block === null || (choice.on && block !== 'viewer');
  const showPicker = choice.on && block === null;
  const chosen = roles.find((role) => role.key === choice.role);
  const change = isEditing ? day3atiChange({ choice, editingRole, staffRole }) : null;
  const missingRole = showErrors && day3atiProblem(choice) === 'chooseRole';

  return (
    <section aria-labelledby={`${hintId}-title`} className="space-y-3 rounded-lg border p-3">
      <div className="space-y-1">
        <h3 id={`${hintId}-title`} className="text-sm font-semibold">
          {t('title')}
        </h3>
        <p id={hintId} className="text-xs text-muted-foreground">
          {t('hint')}
        </p>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <Checkbox
          checked={choice.on && block !== 'viewer'}
          disabled={disabled || !mayTick}
          aria-describedby={hintId}
          onCheckedChange={(on) => onChange({ on: on === true, role: choice.role })}
        />
        <span className="font-medium">{isEditing && editingRole ? t('switchHeld') : t('switch')}</span>
      </label>

      {block === 'viewer' ? <p className="text-xs text-muted-foreground">{t('viewer')}</p> : null}

      {block === 'loading' ? (
        <div className="space-y-2" aria-busy="true" aria-live="polite">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-10 w-full" />
        </div>
      ) : null}

      {block === 'failed' || block === 'UNAVAILABLE' ? (
        <Alert variant="warning" title={t('unavailableTitle')}>
          <p>{t('unavailable')}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry} disabled={loading}>
            <RefreshCw className="size-4" aria-hidden />
            {t('retry')}
          </Button>
        </Alert>
      ) : null}

      {block === 'NOT_CONFIGURED' || block === 'NOT_LINKED' ? (
        <Alert variant="info">{t(`notConnected.${block}`)}</Alert>
      ) : null}

      {block === 'noRoles' ? <Alert variant="info">{t('noRoles')}</Alert> : null}

      {showPicker ? (
        <Field label={t('role')} htmlFor={roleId} required error={missingRole ? t('chooseRole') : undefined}>
          <Select
            value={choice.role}
            onValueChange={(role) => onChange({ on: true, role })}
            disabled={disabled}
          >
            <SelectTrigger id={roleId} aria-invalid={missingRole || undefined}>
              <SelectValue placeholder={t('rolePlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {roles.map((role) => (
                <SelectItem key={role.key} value={role.key}>
                  {day3atiText(role.name, locale)}
                </SelectItem>
              ))}
              {heldButGone && editingRole ? (
                <SelectItem value={editingRole}>{t('heldButGone', { key: editingRole })}</SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {showPicker && chosen ? <RoleSummary role={chosen} locale={locale} /> : null}

      {showPicker && heldButGone && choice.role === editingRole ? (
        <Alert variant="warning">{t('heldButGoneHint')}</Alert>
      ) : null}

      {change === 'replace' ? <Alert variant="info">{t('change.replace')}</Alert> : null}
      {change === 'remove' ? <Alert variant="warning">{t('change.remove')}</Alert> : null}
    </section>
  );
}

/** What the chosen role is for, in Day3ati's words, and which of our screens it opens. */
function RoleSummary({ role, locale }: { role: Day3atiRoleOption; locale: string }) {
  const t = useTranslations('staff.day3ati');
  const tCommon = useTranslations('common');
  const screens = screensOpenedBy(role);
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      {role.description ? <p>{day3atiText(role.description, locale)}</p> : null}
      <p>
        {screens.length > 0
          ? t('opens', { screens: screens.map((screen) => t(`screens.${screen}`)).join(tCommon('listSeparator')) })
          : t('opensNone')}
      </p>
    </div>
  );
}
