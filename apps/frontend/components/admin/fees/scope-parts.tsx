'use client';

import type * as React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

/** A value added to a list, or taken out of it, in the list's own order. */
export function toggled<T extends string>(order: readonly T[], chosen: readonly T[], value: T, on: boolean): T[] {
  return order.filter((item) => (item === value ? on : chosen.includes(item)));
}

/** One box of a filter: the `Checkbox` primitive, its label and an optional line under it (PRIM-27). */
export function ScopeBox({
  id,
  checked,
  onChange,
  title,
  hint,
  disabled = false,
}: {
  id: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  title: string;
  hint?: React.ReactNode;
  /** A box whose answer is decided elsewhere on the step: drawn ticked and said why (`hint`), not left to be changed. */
  disabled?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex select-none items-start gap-2.5 rounded-md border p-2.5 text-sm transition-colors',
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
        checked ? 'border-primary/50 bg-primary/5' : !disabled && 'hover:bg-accent',
      )}
    >
      <Checkbox id={id} className="mt-0.5" checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(next === true)} />
      <span className="min-w-0 space-y-0.5">
        <span className="block font-medium">{title}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

export function FieldError({ message, id }: { message?: string; id: string }) {
  return message ? (
    <p id={id} className="sr-only">
      {message}
    </p>
  ) : null;
}
