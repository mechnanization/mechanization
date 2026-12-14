import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A small +/− pill for the change between the two last complete months.
 *
 * Direction (the arrow) and valence (the colour) are computed separately: an increase is `success` on what was
 * collected and `destructive` on what is overdue, so the colour always means "moving the right way".
 */
export function TrendChip({ pct, goodWhenUp }: { pct: number; goodWhenUp: boolean }) {
  const flat = Math.abs(pct) < 0.05;
  const up = pct > 0;
  const good = flat ? null : up === goodWhenUp;

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums',
        good === null && 'bg-muted text-muted-foreground',
        good === true && 'bg-success/10 text-success',
        good === false && 'bg-destructive/10 text-destructive',
      )}
    >
      {flat ? <Minus className="size-3" aria-hidden /> : up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
      {flat ? '0%' : `${up ? '+' : ''}${pct.toFixed(1)}%`}
    </span>
  );
}
