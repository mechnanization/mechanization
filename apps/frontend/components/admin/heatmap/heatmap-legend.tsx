'use client';

import { useTheme } from 'next-themes';
import { bandTokens } from '@/components/admin/heatmap/heatmap-layers';

/** The colour scale, lowest to highest in reading order. */
export function HeatmapLegend({ label, min, max }: { label: string; min: React.ReactNode; max: React.ReactNode }) {
  const dark = useTheme().resolvedTheme === 'dark';
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>{label}</span>
      <span className="flex items-center gap-2 tabular-nums">
        <span>{min}</span>
        <span className="flex h-2 w-32 overflow-hidden rounded-full" aria-hidden>
          {bandTokens(dark).map((token) => (
            <span key={token} className="flex-1" style={{ background: `var(${token})` }} />
          ))}
        </span>
        <span>{max}</span>
      </span>
    </div>
  );
}
