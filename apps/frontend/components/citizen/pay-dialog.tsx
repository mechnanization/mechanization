'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Banknote, Building2, Clock, Loader2, MapPin, Smartphone } from 'lucide-react';
import type { DeclarePayment } from '@mechanization/shared-schemas';
import type { CitizenPaymentItem, CitizenPortalSettings } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { isPartlyPaid, partlyPaidFigures } from '@/lib/citizen-payments';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Money } from '@/components/ui/money';
import { cn } from '@/lib/utils';

/**
 * How to pay one bill.
 *
 * Neither option settles anything here. Cash is an instruction to visit; the
 * Whish route records the citizen's own claim that they transferred, which a
 * clerk then matches against the municipality's account. The button says
 * "أبلغ عن الدفع" rather than "ادفع" for exactly that reason — promising a
 * citizen their bill is settled when nobody has checked would be the worst
 * thing this screen could do.
 */
export function PayDialog({
  payment,
  settings,
  submitting,
  error,
  onOpenChange,
  onDeclare,
  locale = 'ar',
}: {
  payment: CitizenPaymentItem | null;
  settings: CitizenPortalSettings | null;
  submitting: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  /** A Whish Money report only: cash is an instruction, never declared (open-decisions §21). */
  onDeclare: (input: DeclarePayment) => void;
  locale?: string;
}) {
  const tCitizen = useTranslations('citizen');
  const tDialog = useTranslations('payDialog');
  const whishAvailable = Boolean(settings?.whishMoneyNumber);
  const [method, setMethod] = useState<'CASH' | 'WHISH_MONEY'>('CASH');
  const [reference, setReference] = useState('');

  useEffect(() => {
    if (payment) {
      setMethod(whishAvailable ? 'WHISH_MONEY' : 'CASH');
      setReference('');
    }
  }, [payment, whishAvailable]);

  /** What is left on the bill, written in the page's language: the figure both sentences carry. */
  const remaining = payment ? <Money amount={payment.remaining} locale={locale} exact className="font-semibold" /> : null;

  // Only the Whish report is submitted; cash is an instruction, closed with «حسناً».
  const canSubmit = !submitting && method === 'WHISH_MONEY' && reference.trim().length >= 4;

  return (
    <Dialog open={payment !== null} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={tDialog('close')} className="flex max-h-[85dvh] flex-col gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="shrink-0 space-y-1 border-b p-6 text-start">
          <DialogTitle>
            {tDialog('title', { title: payment?.title ?? '' })}
          </DialogTitle>
          <DialogDescription>
            {/* What is left: a confirmed claim credits only the outstanding balance, never the face value. */}
            {tDialog.rich('amountDue', { amount: () => remaining })}
            {payment && isPartlyPaid(payment) ? (
              <>
                {' · '}
                {tCitizen('partlyPaid', partlyPaidFigures(payment, locale))}
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}

          <div className="grid gap-3">
            <MethodCard
              active={method === 'CASH'}
              onSelect={() => setMethod('CASH')}
              icon={<Building2 className="size-5" aria-hidden />}
              title={tDialog('cashTitle')}
              description={
                tDialog('cashHint')
              }
            />
            {whishAvailable ? (
              <MethodCard
                active={method === 'WHISH_MONEY'}
                onSelect={() => setMethod('WHISH_MONEY')}
                icon={<Smartphone className="size-5" aria-hidden />}
                title={tDialog('whishTitle')}
                description={
                  tDialog('whishHint')
                }
              />
            ) : null}
          </div>

          {method === 'CASH' ? (
            <div className="space-y-2 rounded-lg border bg-muted/30 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                {settings?.cashOfficeAddress ??
                  (tDialog('defaultOffice'))}
              </p>
              <p className="flex items-center gap-2 text-muted-foreground">
                <Clock className="size-4 shrink-0" aria-hidden />
                {settings?.cashOfficeHours ??
                  (tDialog('defaultHours'))}
              </p>
              <p className="text-muted-foreground">
                {tDialog('cashNote')}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <ol className="space-y-2 rounded-lg border bg-muted/30 p-4 text-sm">
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">
                    1.
                  </span>
                  <span>{tDialog.rich('transferTo', { amount: () => remaining })}</span>
                </li>
                <li className="flex items-center justify-center rounded-md border bg-background p-3">
                  <span className="font-mono text-lg font-bold" dir="ltr">
                    {settings?.whishMoneyNumber}
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">
                    2.
                  </span>
                  <span>
                    {tDialog('stepKeepReceipt')}
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-semibold text-primary">
                    3.
                  </span>
                  <span>
                    {tDialog('stepPendingReview')}
                  </span>
                </li>
              </ol>

              <Field
                label={tDialog('referenceLabel')}
                htmlFor="whish-ref"
                required
              >
                <Input
                  id="whish-ref"
                  dir="ltr"
                  className="text-start font-mono"
                  placeholder="TX123456789"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                />
              </Field>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 gap-2 border-t p-6">
          {method === 'CASH' ? (
            /*
              Cash is an instruction to visit, and nothing more: no declaration. «سأدفع في
              البلدية» used to declare one, which put the bill «قيد المراجعة» with no money
              taken — and a bill under review is not settled at the counter until a clerk
              answers the claim. With online payment paused (lib/online-payment.ts) this
              dialog is where every citizen is sent to learn how to pay.
            */
            <Button onClick={() => onOpenChange(false)}>{tDialog('cashDone')}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                {tDialog('cancel')}
              </Button>
              <Button
                disabled={!canSubmit}
                onClick={() => onDeclare({ method: 'WHISH_MONEY', whishTransactionRef: reference.trim() })}
              >
                {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                {tDialog('declare')}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MethodCard({
  active,
  onSelect,
  icon,
  title,
  description,
}: {
  active: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'flex items-start gap-3 rounded-lg border p-4 text-start transition-colors',
        active ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:bg-accent',
      )}
    >
      <span
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-lg',
          active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}

/** Kept for the payments page's empty state. */
export { Banknote };
