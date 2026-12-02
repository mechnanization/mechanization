'use client';

import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  Check,
  Loader2,
  Undo2,
  X,
} from 'lucide-react';
import {
  ApiRequestError,
  logApiError,
  restoreLandlordLink,
  unlinkLandlord,
} from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

/**
 * Press feedback on the two answers — a 3% scale, not a colour flash, so the
 * control acknowledges the tap before the request returns. Motion-reduced
 * readers keep the colour change and lose the movement.
 */
export const PRESSABLE =
  'transition-[transform,background-color,color] duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none motion-reduce:transition-colors';

export interface LandlordResolution {
  kind: 'linked' | 'dismissed';
  propertyEntryId: string;
  ownerName: string | null;
  candidateIds: string[];
}

/**
 * The settled rows on a list, and the «تراجع» for each.
 *
 * A settled card is replaced by a one-line placeholder rather than removed, so
 * the rows below never jump up under the cursor — which is how the next card
 * gets answered by accident. The undo is offered twice: in the toast, for the
 * moment right after, and on the placeholder, for as long as the list is on
 * screen.
 */
export function useLandlordResolutions({
  tenant,
  token,
}: {
  tenant: string;
  token: string;
}) {
  const t = useTranslations('landlordLink');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [resolved, setResolved] = useState<Record<string, LandlordResolution>>({});
  const [undoing, setUndoing] = useState<string | null>(null);
  // The undo is offered twice — the toast and the placeholder — and both can be
  // pressed before `undoing` re-renders either. One request per claim (STA-4).
  const undoInFlight = useRef(new Set<string>());

  const undo = useCallback(
    async (resolution: LandlordResolution) => {
      const id = resolution.propertyEntryId;
      if (undoInFlight.current.has(id)) return;
      undoInFlight.current.add(id);
      setUndoing(id);
      try {
        if (resolution.kind === 'linked') {
          const result = await unlinkLandlord(tenant, token, resolution.propertyEntryId);
          if (result.kept.length > 0) {
            toast.warning(t('card.undoKept'), {
              description: t('card.undoKeptHint'),
            });
          }
        } else {
          await restoreLandlordLink(tenant, token, resolution.propertyEntryId, resolution.candidateIds);
        }
        /*
          The claim is open again. «فحص الرابط» re-reads it *before* the answer
          is cleared, so its card comes back with the claim as it now stands
          rather than the closed read from before (resolves at once where no
          screen is reading it). Then the queue and its count: without these
          the row an undo just reopened stays missing until a manual refresh.
        */
        await queryClient.invalidateQueries({ queryKey: ['landlord-link', tenant, id] });
        setResolved((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        void queryClient.invalidateQueries({ queryKey: ['landlord-links', tenant] });
        void queryClient.invalidateQueries({ queryKey: ['landlord-links-summary', tenant] });
      } catch (caught) {
        logApiError(caught);
        toast.error(t('card.undoFailed'), {
          description: caught instanceof ApiRequestError ? caught.message : undefined,
        });
      } finally {
        undoInFlight.current.delete(id);
        setUndoing((current) => (current === id ? null : current));
      }
    },
    [tenant, token, toast, t, queryClient],
  );

  const resolve = useCallback(
    (resolution: LandlordResolution) => {
      setResolved((current) => ({ ...current, [resolution.propertyEntryId]: resolution }));
      const action = { label: t('card.undo'), onClick: () => void undo(resolution) };
      if (resolution.kind === 'linked') {
        toast.success(t('card.ownerLinked'), {
          description: t('card.linkedToast', { name: resolution.ownerName ?? '' }),
          action,
          duration: 8000,
        });
      } else {
        toast.info(t('card.answerRecorded'), {
          description: t('card.dismissedToast'),
          action,
          duration: 8000,
        });
      }
    },
    [toast, undo, t],
  );

  const clear = useCallback(() => setResolved({}), []);

  return { resolved, resolve, undo, undoing, clear };
}

/** The line a settled card leaves behind, with its undo. */
export function LandlordProposalResolved({
  resolution,
  onUndo,
  undoing,
}: {
  resolution: LandlordResolution;
  onUndo: () => void;
  undoing: boolean;
}) {
  const t = useTranslations('landlordLink');
  const linked = resolution.kind === 'linked';

  return (
    <div
      role="status"
      className={cn(
        'flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed px-4 py-3 text-sm',
        linked ? 'border-success/40 bg-success/10' : 'bg-muted/20',
      )}
    >
      {linked ? (
        <Check className="size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <X className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span className={cn('min-w-0 flex-1', !linked && 'text-muted-foreground')}>
        {linked
          ? t('card.linkedTo', { name: resolution.ownerName ?? '' })
          : t('card.dismissedLine')}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onClick={onUndo}
        disabled={undoing}
        className={cn(PRESSABLE, 'h-9')}
      >
        {undoing ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Undo2 className="size-4" aria-hidden />
        )}
        {t('card.undo')}
      </Button>
    </div>
  );
}
