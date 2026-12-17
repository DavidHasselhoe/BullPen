'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { menuPanel, outlineButton } from '@/components/holdings-next/PositionRow';
import { EditIcon } from '@/components/icons/edit';
import { PlusIcon } from '@/components/icons/plus';
import { ShareIcon } from '@/components/icons/share';
import { AddToListIcon } from '@/components/icons/add-to-list';
import { TrashIcon } from '@/components/icons/trash';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { CreateListDialog } from '@/components/watchlist/CreateListDialog';
import { PaywallDialog } from '@/components/watchlist/PaywallDialog';
import { ShareListDialog } from '@/components/watchlist/ShareListDialog';
import { useDeleteWatchlistList, type WatchlistList } from '@/hooks/use-watchlist';
import { useWatchlistLimits } from '@/hooks/use-watchlist-limits';
import { cn } from '@/lib/utils';

/** The lists as a row of tabs: name, colour dot, count. "New list" asks for Pro past the free limit. */
export function ListTabs({ lists, activeId, onSelect }: { lists: WatchlistList[]; activeId: string | null; onSelect: (id: string) => void }) {
  const { t } = useTranslation('watchlist');
  const { canCreateList } = useWatchlistLimits();
  const [createOpen, setCreateOpen] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);

  return (
    <>
      <div role="tablist" aria-label={t('wlNextListsLabel')} className="-mx-4 flex items-end gap-5 overflow-x-auto overflow-y-hidden px-4 shadow-[inset_0_-1px_0_var(--border)] sm:mx-0 sm:px-0">
        {lists.map((l) => {
          const on = l.id === activeId;
          return (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onSelect(l.id)}
              className={cn(
                'flex h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 text-sm transition-colors',
                on ? 'border-foreground font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {l.color && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />}
              {l.name}
              <span className="text-xs tabular-nums text-muted-foreground">{l.item_count}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => (canCreateList ? setCreateOpen(true) : setPaywallOpen(true))}
          className="flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <PlusIcon className="h-3.5 w-3.5" aria-hidden />
          {t('watchlistNewList')}
        </button>
      </div>
      <CreateListDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={onSelect} />
      <PaywallDialog open={paywallOpen} onOpenChange={setPaywallOpen} />
    </>
  );
}

/** Everything done to the list as a whole: rename, share, start one from a theme, delete. */
export function ListMenu({ list, canShare, onTemplates, onDeleted }: {
  list: WatchlistList | null;
  /** Sharing an empty list shows visitors nothing. */
  canShare: boolean;
  onTemplates: () => void;
  onDeleted: (id: string) => void;
}) {
  const { t } = useTranslation('watchlist');
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState(false);
  const deleteList = useDeleteWatchlistList();

  const remove = async () => {
    if (!list) return;
    setError(false);
    try {
      await deleteList.mutateAsync(list.id);
      setConfirmOpen(false);
      onDeleted(list.id);
    } catch {
      setError(true);
    }
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger className={cn(outlineButton, 'pointer-coarse:h-11')}>{t('wlNextMore')}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={menuPanel}>
          {list && <DropdownMenuItem onSelect={() => setEditOpen(true)}><EditIcon />{t('wlNextRename')}</DropdownMenuItem>}
          {list && canShare && <DropdownMenuItem onSelect={() => setShareOpen(true)}><ShareIcon />{t(list.share_token ? 'wlNextShared' : 'wlNextShare')}</DropdownMenuItem>}
          <DropdownMenuItem onSelect={onTemplates}><AddToListIcon />{t('wlNextTemplates')}</DropdownMenuItem>
          {list && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setConfirmOpen(true)} className="text-destructive focus:text-destructive"><TrashIcon />{t('watchlistDeleteTitle')}</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {list && (
        <>
          <CreateListDialog key={list.id} list={list} open={editOpen} onOpenChange={setEditOpen} />
          <ShareListDialog list={list} open={shareOpen} onOpenChange={setShareOpen} />
          <Dialog open={confirmOpen} onOpenChange={(o) => { setConfirmOpen(o); setError(false); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('watchlistDeleteConfirmTitle', { name: list.name })}</DialogTitle>
                <DialogDescription>{t('watchlistDeleteConfirmBody', { count: list.item_count })}</DialogDescription>
              </DialogHeader>
              {error && <p role="alert" className="text-sm text-destructive">{t('wlNextDeleteFailed')}</p>}
              <DialogFooter>
                <Button variant="outline" onClick={() => setConfirmOpen(false)}>{t('createListCancel')}</Button>
                <Button variant="destructive" onClick={remove} disabled={deleteList.isPending}>{t('watchlistDeleteConfirmButton')}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  );
}
