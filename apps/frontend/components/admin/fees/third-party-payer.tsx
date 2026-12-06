'use client';

import { useTranslations } from 'next-intl';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { CitizenPicker } from '@/components/admin/citizen-picker';
import type { ThirdPartyChoice } from '@/lib/third-party-payer';

/**
 * «دفعها شخص آخر» (BF-79): the box, and once it is ticked the file of the person handing the money over, found
 * with the one citizen picker. The bill's own citizen is left out of the search (the server refuses them as the
 * payer). Used by the counter's settle page and the citizen file's cash page alike; a shared unit bill uses
 * `SharedBillPayerField` instead. The rules are `lib/third-party-payer.ts`.
 */
export function ThirdPartyPayerField({
  id,
  tenant,
  token,
  billCitizenId,
  value,
  onChange,
  disabled,
}: {
  id: string;
  tenant: string;
  token: string | null;
  billCitizenId: string | null;
  value: ThirdPartyChoice;
  onChange: (next: ThirdPartyChoice) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('counterPayment.thirdParty');
  const toggleId = `${id}-toggle`;
  return (
    <div className="space-y-3">
      <label htmlFor={toggleId} className="flex cursor-pointer select-none items-start gap-2.5 text-sm font-medium">
        <Checkbox
          id={toggleId}
          className="mt-0.5"
          checked={value.on}
          disabled={disabled}
          // Unticking forgets the choice, so a payment never carries a payer nobody is looking at.
          onCheckedChange={(next) => onChange(next === true ? { on: true, picked: value.picked } : { on: false, picked: null })}
        />
        <span className="space-y-0.5">
          <span className="block">{t('toggle')}</span>
          <span className="block text-xs font-normal text-muted-foreground">{t('hint')}</span>
        </span>
      </label>
      {value.on ? (
        <Field label={t('label')} htmlFor={id} required>
          <CitizenPicker
            id={id}
            tenant={tenant}
            token={token}
            value={value.picked}
            onChange={(picked) => onChange({ on: true, picked })}
            exclude={billCitizenId ? [billCitizenId] : []}
          />
          {/* Why the press waits; not an error, since nobody has answered wrongly yet. */}
          {value.picked ? null : <p className="text-xs text-muted-foreground">{t('required')}</p>}
        </Field>
      ) : null}
    </div>
  );
}
