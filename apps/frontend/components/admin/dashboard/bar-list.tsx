import { count } from '@/lib/dashboard-figures';

/** Named counts, each with a bar measured against the largest. The bar is a picture; the number carries the value. */
export function BarList({ rows }: { rows: ReadonlyArray<{ key: string; label: string; value: number }> }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <dl className="space-y-2.5">
      {rows.map((row) => (
        <div key={row.key} className="flex items-center gap-3">
          <dt className="w-32 shrink-0 break-words text-xs">{row.label}</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-3">
            <span aria-hidden className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full" style={{ width: `${(row.value / max) * 100}%`, background: 'var(--viz-series-1)' }} />
            </span>
            <span className="w-12 text-end text-sm font-semibold tabular-nums">{count(row.value)}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
