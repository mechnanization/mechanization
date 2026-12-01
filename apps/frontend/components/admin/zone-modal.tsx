'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field } from '@/components/ui/field';
import type { ZoneDetail } from '@/lib/api-client';

/**
 * A fixed palette rather than a free colour picker.
 *
 * Zones are read as a set on one map, so what matters is that any two are
 * told apart at a glance — a choice a native colour input actively works
 * against, since it makes two barely-distinguishable blues as easy to pick as
 * two opposite hues. These eight are spaced around the wheel and hold up
 * against both satellite imagery and the light basemap. Each is named in
 * `zones.modal.colors`, for its button's screen-reader label.
 */
const PALETTE = [
  { hex: '#3B82F6', name: 'blue' },
  { hex: '#10B981', name: 'green' },
  { hex: '#F59E0B', name: 'orange' },
  { hex: '#EF4444', name: 'red' },
  { hex: '#8B5CF6', name: 'purple' },
  { hex: '#EC4899', name: 'pink' },
  { hex: '#14B8A6', name: 'teal' },
  { hex: '#84CC16', name: 'lime' },
] as const;

export interface ZoneFormValues {
  name: string;
  code: string;
  color: string;
  description: string;
}

/**
 * A sector's name, code, colour and notes, asked when its parcels are saved.
 *
 * PAGE-09 (cleanup sprint, 2026-12-01): its words are `zones.modal`; they were inline pairs. The page's locale is
 * next-intl's, so the prop it was given is gone.
 */
export function ZoneModal({
  open,
  zone,
  parcelCount,
  saving,
  error,
  fieldErrors,
  onSave,
  onOpenChange,
}: {
  open: boolean;
  /** The sector being edited, or null when creating a new one. */
  zone: ZoneDetail | null;
  /** Parcels currently selected on the map — the membership about to be saved. */
  parcelCount: number;
  saving: boolean;
  error: string | null;
  fieldErrors: Record<string, string>;
  onSave: (values: ZoneFormValues) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('zones.modal');
  const [values, setValues] = useState<ZoneFormValues>({
    name: '',
    code: '',
    color: PALETTE[0].hex,
    description: '',
  });

  useEffect(() => {
    if (!open) return;
    setValues({
      name: zone?.name ?? '',
      code: zone?.code ?? '',
      color: zone?.color ?? PALETTE[0].hex,
      description: zone?.description ?? '',
    });
  }, [open, zone]);

  const set = <K extends keyof ZoneFormValues>(key: K, value: ZoneFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('close')} className="max-w-md">
        <DialogHeader>
          <DialogTitle>{zone ? t('editTitle') : t('newTitle')}</DialogTitle>
          <DialogDescription>
            {parcelCount > 0 ? t('selectedOnMap', { count: parcelCount }) : t('noneYet')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Field label={t('name')} htmlFor="zone-name" required error={fieldErrors.name}>
            <Input
              id="zone-name"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder={t('namePlaceholder')}
            />
          </Field>

          <Field label={t('code')} htmlFor="zone-code" required error={fieldErrors.code}>
            <Input
              id="zone-code"
              value={values.code}
              onChange={(e) => set('code', e.target.value)}
              placeholder="SEC-A1"
              dir="ltr"
              className="text-start"
            />
          </Field>

          <Field label={t('color')} htmlFor="zone-color" required error={fieldErrors.color}>
            <div id="zone-color" className="flex flex-wrap gap-2">
              {PALETTE.map((swatch) => {
                const active = values.color.toUpperCase() === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => set('color', swatch.hex)}
                    aria-label={t(`colors.${swatch.name}`)}
                    aria-pressed={active}
                    className={`size-9 rounded-full border-2 transition-transform ${
                      active
                        ? 'scale-110 border-foreground ring-2 ring-ring ring-offset-2 ring-offset-background'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                );
              })}
            </div>
          </Field>

          <Field label={t('notes')} htmlFor="zone-description" error={fieldErrors.description}>
            <Textarea
              id="zone-description"
              value={values.description}
              onChange={(e) => set('description', e.target.value)}
              rows={2}
              placeholder={t('notesPlaceholder')}
            />
          </Field>

          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button onClick={() => onSave(values)} disabled={saving || !values.name.trim() || !values.code.trim()}>
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {zone ? t('saveChanges') : t('create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
