'use client';

import { useCallback, useId, useRef, useState } from 'react';
import { CheckCircle2, Map as MapIcon } from 'lucide-react';
import {
  ApiRequestError,
  importCadastre,
  logApiError,
  type CadastreImportResult,
} from '@/lib/api-client';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { FileInput } from '@/components/ui/file-input';
import { useToast } from '@/components/ui/toast';
import { Notice, SettingsCard, StatusTile } from './settings-ui';
import { cn } from '@/lib/utils';

/**
 * السجل العقاري — the parcel geometry the map draws from.
 *
 * Moved here from the map screen's header. Replacing a municipality's cadastre
 * is configuration done once at setup and rarely again; sitting it beside the
 * map meant a destructive, whole-municipality import was one mis-click away
 * every time a clerk opened the map to look up an address. Settings is where
 * the things you change deliberately live.
 *
 * The import *replaces* the parcel layer rather than merging into it, which is
 * the one fact worth knowing before pressing the button — so it is stated above
 * the drop zone rather than discovered from the result.
 */
export function CadastreSection({
  tenant,
  token,
}: {
  tenant: string;
  token: string;
}) {
  const t = useTranslations('settings.cadastre');
  const toast = useToast();
  const fileInputId = useId();

  const [uploading, setUploading] = useState(false);
  // SUBMIT-04: `uploading` is React state, set asynchronously, so a double-click can pass
  // its stale read. The ref is checked and set first, and released when the write settles.
  const uploadingRef = useRef(false);
  const [result, setResult] = useState<CadastreImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(
    async (file: File) => {
      // Extension only — the server parses and validates the contents, and a
      // client-side guess about GeoJSON structure would either duplicate that
      // check or contradict it.
      if (!/\.(geojson|json)$/i.test(file.name)) {
        toast.error(t('wrongFormat'));
        return;
      }

      if (uploadingRef.current) return;
      uploadingRef.current = true;
      setUploading(true);
      setError(null);
      setResult(null);
      try {
        const imported = await importCadastre(tenant, token, file);
        setResult(imported);
        toast.success(t('imported'));
      } catch (caught) {
        logApiError(caught);
        const message =
          caught instanceof ApiRequestError ? caught.message : t('failed');
        setError(message);
        toast.error(message);
      } finally {
        setUploading(false);
        uploadingRef.current = false;
      }
    },
    [tenant, token, toast, t],
  );

  return (
    <div className="space-y-4">
      <SettingsCard
        icon={MapIcon}
        title={t('heading')}
        hint={t('hint')}
      >
        <div className="space-y-4">
          <Notice title={t('replaceWarning')}>{t('replaceWarningWhy')}</Notice>

          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}

          <FileInput
            id={fileInputId}
            accept=".geojson,application/geo+json,application/json"
            disabled={uploading}
            onSelect={(files) => {
              const file = files[0];
              if (file) void upload(file);
            }}
            label={uploading ? t('uploading') : `${t('upload')} ${t('dropHint')}`}
            hint={t('constraints')}
          />

          {result ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <StatusTile
                label={t('parcelsImported')}
                icon={<CheckCircle2 className="size-3.5 text-success" aria-hidden />}
              >
                <p className="font-medium tabular-nums" dir="ltr">
                  {result.parcelsImported.toLocaleString('en-US')}
                </p>
              </StatusTile>
              <StatusTile label={t('linesImported')}>
                <p className="font-medium tabular-nums" dir="ltr">
                  {result.linesImported.toLocaleString('en-US')}
                </p>
              </StatusTile>
              {/*
                Skipped features are reported even when zero. A silent "imported
                4,000" hides that 200 more were dropped as invalid, and the
                municipality only finds the gap when a parcel it expects is not
                on the map.
              */}
              <StatusTile label={t('parcelsSkipped')}>
                <p
                  className={cn(
                    'font-medium tabular-nums',
                    result.parcelsSkipped > 0 && 'text-warning',
                  )}
                  dir="ltr"
                >
                  {result.parcelsSkipped.toLocaleString('en-US')}
                </p>
              </StatusTile>
            </div>
          ) : null}

          {result ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="soft-success">{t('imported')}</Badge>
              {t('reloadMapHint')}
            </p>
          ) : null}
        </div>
      </SettingsCard>
    </div>
  );
}
