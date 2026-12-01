'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, KeyRound } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** A new administrator's authenticator key, as `createStaff` answered it. */
export interface CreatedTotp {
  email: string;
  name: string;
  secret: string;
  keyUri: string;
}

/**
 * The authenticator key of an administrator account just created, shown once (PAGE-15: moved out of the staff page,
 * its words in `staff.totp`). The server never sends it again; if it is lost it is reset from the command line.
 */
export function CreatedTotpDialog({
  created,
  onClose,
}: {
  created: CreatedTotp | null;
  onClose: () => void;
}): React.JSX.Element {
  const t = useTranslations('staff.totp');
  const [copied, setCopied] = useState(false);
  const close = () => {
    setCopied(false);
    onClose();
  };
  const strong = (chunks: React.ReactNode) => <strong>{chunks}</strong>;

  return (
    <Dialog open={created !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-md" closeLabel={t('close')}>
        <DialogHeader>
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-warning/10 text-warning ring-1 ring-warning/20">
            <KeyRound className="size-6" />
          </div>
          <DialogTitle className="text-center text-xl font-bold">{t('title')}</DialogTitle>
          <DialogDescription className="text-center text-sm leading-relaxed">
            {t.rich('created', {
              name: created?.name ?? '',
              strong: (chunks) => <span className="font-semibold text-foreground">{chunks}</span>,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2 rounded-xl border border-border/80 bg-muted/40 p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('setupKey')}</span>
              <span className="font-mono">{created?.email}</span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border bg-background px-3 py-2.5 text-center font-mono text-base font-bold tracking-widest text-primary selection:bg-primary/20">
                {created?.secret}
              </code>
              <Button
                type="button"
                variant="outline"
                size="default"
                className="shrink-0 gap-1.5"
                onClick={() => {
                  if (created) {
                    void navigator.clipboard.writeText(created.secret);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }
                }}
              >
                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                <span className="text-xs">{copied ? t('copied') : t('copy')}</span>
              </Button>
            </div>
          </div>

          <Alert variant="warning" title={t('notice')}>
            {t.rich('onceOnly', { strong })}
          </Alert>
        </div>

        <DialogFooter>
          <Button type="button" className="w-full" onClick={close}>
            {t('done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
