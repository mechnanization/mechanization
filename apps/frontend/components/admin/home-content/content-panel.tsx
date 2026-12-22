'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, type LucideIcon } from 'lucide-react';
import type { HomeText } from '@mechanization/shared-schemas';
import { deleteHomeContent, logApiError, type HomeContentList, type HomeContentLists } from '@/lib/api-client';
import { homeContentKeys, useHomeContent, type HomeContentSession } from '@/lib/home-content';
import { newsName } from '@/lib/news';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

/**
 * One tab of «واجهة التطبيق»: what it is for, the add button, the list, and the
 * form and the delete confirmation it opens. The three tabs differ in how a list
 * is drawn (`children`) and what its form asks (`form`); their words are under
 * `homeContent.<list>`.
 */
export function ContentPanel<L extends HomeContentList>({
  session,
  list,
  icon,
  nameOf,
  refreshAt,
  form,
  children,
}: {
  session: HomeContentSession;
  list: L;
  icon: LucideIcon;
  /** What an item is called in its buttons and its confirmation. */
  nameOf: (item: HomeContentLists[L]['view']) => HomeText;
  /** When the list stops being true on its own (a notice starts or ends): it is read again then. */
  refreshAt?: (items: ReadonlyArray<HomeContentLists[L]['view']>) => number | null;
  form: (props: {
    editing: HomeContentLists[L]['view'] | null;
    items: ReadonlyArray<HomeContentLists[L]['view']>;
    onClose: () => void;
  }) => ReactNode;
  /** The list, given what draws an item's «تعديل» and «حذف». */
  children: (
    items: Array<HomeContentLists[L]['view']>,
    actions: (item: HomeContentLists[L]['view']) => ReactNode,
  ) => ReactNode;
}): React.JSX.Element {
  type Item = HomeContentLists[L]['view'];
  const t = useTranslations(`homeContent.${list as HomeContentList}`);
  const tHome = useTranslations('homeContent');
  const tCommon = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const query = useHomeContent(session, list, t('loadError'));
  /** The form: `undefined` closed, `null` adding, an item editing it. */
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const name = (item: Item): string => newsName(nameOf(item), session.locale);

  const at = query.data && refreshAt ? refreshAt(query.data) : null;
  const { refetch } = query;
  useEffect(() => {
    if (at === null) return;
    // A second after, so Day3ati's clock has passed it too; a timer cannot wait longer than about 24 days.
    const timer = setTimeout(refetch, Math.min(Math.max(at - Date.now(), 0) + 1000, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [at, refetch]);

  const view = readView(query.data, query.error);
  if (view.state === 'loading') return <LoadingState />;
  if (view.state === 'failed') {
    return (
      <ErrorState
        title={t('loadError')}
        description={query.refusal ?? undefined}
        offline={query.offline}
        onRetry={query.refetch}
      />
    );
  }

  const remove = async (): Promise<void> => {
    if (!deleting) return;
    try {
      await deleteHomeContent(session.tenant, session.token, session.locale, list, deleting.id);
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof Error ? caught.message : tHome('failed'));
    } finally {
      void client.invalidateQueries({ queryKey: homeContentKeys.list(session.tenant, list) });
    }
    toast.success(t('deleted'));
  };

  const add = (
    <Button onClick={() => setEditing(null)}>
      <Plus className="size-4" aria-hidden />
      {t('add')}
    </Button>
  );
  const actions = (item: Item): ReactNode => (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="sm"
        className="!w-auto"
        aria-label={tHome('editNamed', { name: name(item) })}
        onClick={() => setEditing(item)}
      >
        <Pencil className="size-4" aria-hidden />
        {tCommon('edit')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="!w-auto text-destructive hover:text-destructive"
        aria-label={tHome('deleteNamed', { name: name(item) })}
        onClick={() => setDeleting(item)}
      >
        <Trash2 className="size-4" aria-hidden />
        {tCommon('delete')}
      </Button>
    </div>
  );

  return (
    <div className="space-y-4">
      {view.data.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-sm text-muted-foreground">{t('intro')}</p>
          {add}
        </div>
      ) : null}
      {view.refreshFailed ? (
        <RefreshFailedAlert message={query.refusal ?? view.refreshFailed} onRetry={query.refetch} />
      ) : null}
      {view.data.length === 0 ? (
        <EmptyState icon={icon} title={t('empty')} description={t('intro')} action={add} />
      ) : (
        children(view.data, actions)
      )}

      {editing !== undefined
        ? form({ editing, items: view.data, onClose: () => setEditing(undefined) })
        : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => (open ? undefined : setDeleting(null))}
        title={t('deleteTitle', { name: deleting ? name(deleting) : '' })}
        description={t('deleteBody')}
        confirmLabel={t('deleteConfirm')}
        cancelLabel={tCommon('cancel')}
        busyLabel={tHome('deleting')}
        onConfirm={remove}
      />
    </div>
  );
}
