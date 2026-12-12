import { useId } from 'react';
import { ArrowLeft, ArrowRight, CloudOff, Ellipsis, FileQuestion, Loader2, Save, ShieldAlert, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/*
  The citizen form's two action bars (GOD-22 phase 2a; laid out by FX-06, D3-682): the
  phone's bar pinned to the bottom of the screen, and the laptop's sticky row. Both
  are always in the page, one hidden by CSS, so they take the same props.

  Phone: two buttons that move through the wizard and save on its last step, and a ⋯
  menu for the rest. The ⋯ sits at the bar's end rather than in the page header,
  which has no slot for a page's own action.
  Laptop: the wizard's moves and the flag count at the start, then cancel, quick save
  and save at the end.
*/
export interface ActionBarProps {
  mode: 'create' | 'edit';
  /** The browser has no connection, so saving queues the record on the device. */
  offline: boolean;
  submitting: boolean;
  /** Server-side failure; the desktop bar shows it above its buttons. */
  error: string | null;
  /** The open step's position, 0 for the first. */
  wizardIndex: number;
  isLastStep: boolean;
  /** How many fields are flagged «غير مؤكَّد». */
  flagCount: number;
  /** A new file for somebody the register is certain about: saving is closed, with the reason beside it. */
  refusedAsDuplicate: boolean;
  refusedReason: string;
  onBack: () => void;
  onNext: () => void;
  onCancel: () => void;
  onOpenUnverified: () => void;
  onQuickSave: () => void;
  onSave: () => void;
}

/** 48px under a finger, 16px words. The forward button takes more of the row, so «حفظ وإنشاء» fits on one line. */
const PHONE_BUTTON = 'h-11 min-w-0 gap-1.5 px-3 text-base font-semibold coarse:min-h-touch';
const PHONE_BACK = cn(PHONE_BUTTON, 'flex-1');
const PHONE_FORWARD = cn(PHONE_BUTTON, 'flex-[1.6]');
const MENU_ITEM = 'min-h-touch text-base';

export function MobileActionBar({
  mode,
  offline,
  submitting,
  wizardIndex,
  isLastStep,
  flagCount,
  refusedAsDuplicate,
  refusedReason,
  onBack,
  onNext,
  onCancel,
  onOpenUnverified,
  onQuickSave,
  onSave,
}: Omit<ActionBarProps, 'error'>) {
  const t = useTranslations('citizenForm.actions');
  const barReasonId = useId();
  const menuReasonId = useId();
  const saveClosed = submitting || refusedAsDuplicate;

  /* Padded past the home indicator: without it the save row is the strip of screen
     iOS reserves for its own gesture, and every tap there is a swipe up instead. */
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 block sm:hidden border-t border-border/80 bg-background/95 p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-2xl backdrop-blur supports-[backdrop-filter]:bg-background/90">
      {refusedAsDuplicate ? (
        <p id={barReasonId} className="mb-2 flex items-center gap-1.5 text-sm font-medium text-destructive">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          {refusedReason}
        </p>
      ) : null}
      <div className="flex items-stretch gap-2">
        {wizardIndex > 0 ? (
          <Button type="button" variant="outline" onClick={onBack} className={PHONE_BACK}>
            <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
            <span className="truncate">{t('back')}</span>
          </Button>
        ) : null}

        {!isLastStep ? (
          <Button type="button" onClick={onNext} className={PHONE_FORWARD}>
            <span className="truncate">{t('next')}</span>
            <ArrowRight className="size-4 shrink-0 rtl:rotate-180" aria-hidden />
          </Button>
        ) : (
          <Button
            type="button"
            onClick={onSave}
            disabled={saveClosed}
            aria-describedby={refusedAsDuplicate ? barReasonId : undefined}
            className={PHONE_FORWARD}
          >
            {submitting ? (
              <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
            ) : offline ? (
              <CloudOff className="size-4 shrink-0" aria-hidden />
            ) : (
              <Save className="size-4 shrink-0" aria-hidden />
            )}
            {/* «حفظ» on a correction: «حفظ وإنشاء» on a record that already exists
                promised a second file. */}
            <span className="whitespace-normal leading-tight">
              {offline || mode === 'edit' ? t('save') : t('saveAndCreate')}
            </span>
          </Button>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t('more', { count: flagCount })}
              className={cn(
                'relative h-11 w-11 shrink-0 coarse:min-h-touch coarse:min-w-touch',
                flagCount > 0 && 'border-warning/50',
              )}
            >
              <Ellipsis className="size-5" aria-hidden />
              {flagCount > 0 ? (
                <Badge
                  variant="warning"
                  aria-hidden
                  className="absolute -end-1.5 -top-1.5 min-w-5 justify-center px-1 tabular-nums"
                >
                  {flagCount}
                </Badge>
              ) : null}
            </Button>
          </DropdownMenuTrigger>
          {/* Capped, so a long refusal wraps inside the screen instead of widening the menu past it. */}
          <DropdownMenuContent align="end" side="top" className="min-w-60 max-w-72">
            {/*
              Quick save is offered on a correction as well, so the two forms carry
              the same controls: a blanket reason on an edit excuses gaps in a record
              already reviewed once, and the dialog still names the count and writes
              the reason onto every gap it covers.
            */}
            <DropdownMenuItem
              disabled={saveClosed}
              onSelect={onQuickSave}
              aria-describedby={refusedAsDuplicate ? menuReasonId : undefined}
              className={MENU_ITEM}
            >
              <Zap aria-hidden />
              {t('quickSave')}
            </DropdownMenuItem>
            {refusedAsDuplicate ? (
              // Outside the item, so the reason is not dimmed with it (CTL-8).
              <p id={menuReasonId} className="flex items-start gap-1.5 px-2.5 pb-2 text-sm font-medium text-destructive">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {refusedReason}
              </p>
            ) : null}
            <DropdownMenuItem
              onSelect={onOpenUnverified}
              className={cn(
                MENU_ITEM,
                'tabular-nums',
                flagCount > 0 && 'text-warning focus:text-warning [&_svg]:text-warning',
              )}
            >
              <FileQuestion aria-hidden />
              {t('unverifiedCount', { count: flagCount })}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onCancel} className={MENU_ITEM}>
              {t('cancel')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** One height and size for every laptop button. */
const DESK_BUTTON = 'h-10 gap-1.5 rounded-lg px-4 text-sm font-medium';

export function DesktopActionBar({
  mode,
  offline,
  submitting,
  error,
  wizardIndex,
  isLastStep,
  flagCount,
  refusedAsDuplicate,
  refusedReason,
  onBack,
  onNext,
  onCancel,
  onOpenUnverified,
  onQuickSave,
  onSave,
}: ActionBarProps) {
  const t = useTranslations('citizenForm.actions');
  const reasonId = useId();
  const saveClosed = submitting || refusedAsDuplicate;

  return (
    <div className="sticky bottom-0 z-30 hidden sm:block -mx-4 -mb-6 mt-8 border-t border-border/80 bg-background/95 px-4 py-3 shadow-md backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {error ? (
        <Alert variant="destructive" live="alert" className="mb-2.5">
          {error}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={wizardIndex === 0}
            className={DESK_BUTTON}
          >
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
            {t('back')}
          </Button>
          {!isLastStep ? (
            <Button type="button" variant="outline" onClick={onNext} className={DESK_BUTTON}>
              {t('next')}
              <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenUnverified}
            className={cn(DESK_BUTTON, 'tabular-nums', flagCount > 0 && 'text-warning hover:text-warning')}
          >
            {t('unverifiedCount', { count: flagCount })}
          </Button>
        </div>

        {/* The reason shrinks and wraps beside the saves it explains rather than pushing them onto a row of their own. */}
        {refusedAsDuplicate ? (
          <p id={reasonId} className="flex min-w-48 flex-1 basis-0 items-center justify-end gap-1.5 text-end text-sm font-medium text-destructive">
            <ShieldAlert className="size-4 shrink-0" aria-hidden />
            {refusedReason}
          </p>
        ) : (
          <div className="hidden flex-auto items-center justify-center gap-2 text-xs text-muted-foreground lg:flex">
            <span className={cn('inline-block size-2 rounded-full', offline ? 'bg-warning' : 'bg-primary/60')} />
            <span>{offline ? t('statusOffline') : mode === 'edit' ? t('statusEditing') : t('statusNew')}</span>
          </div>
        )}

        {/* `ms-auto`: on a narrow laptop the row wraps, and the saves stay at its end. */}
        <div className="ms-auto flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={submitting}
            className={cn(DESK_BUTTON, 'hover:bg-muted')}
          >
            {t('cancel')}
          </Button>
          {/* Both modes, for the reason the phone's menu gives. */}
          <Button
            type="button"
            variant="outline"
            onClick={onQuickSave}
            disabled={saveClosed}
            aria-describedby={refusedAsDuplicate ? reasonId : undefined}
            className={DESK_BUTTON}
          >
            <Zap className="size-4" aria-hidden />
            {t('quickSave')}
          </Button>
          <Button
            type="button"
            onClick={onSave}
            disabled={saveClosed}
            aria-describedby={refusedAsDuplicate ? reasonId : undefined}
            className={DESK_BUTTON}
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : offline ? (
              <CloudOff className="size-4" aria-hidden />
            ) : (
              <Save className="size-4" aria-hidden />
            )}
            {offline ? t('saveOnDevice') : mode === 'edit' ? t('saveChanges') : t('saveAndCreate')}
          </Button>
        </div>
      </div>
    </div>
  );
}
