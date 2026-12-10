'use client';

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon } from '@/components/icons/plus';
import { ChevronDownIcon } from '@/components/icons/chevron';
import { EditIcon } from '@/components/icons/edit';
import { TrashIcon } from '@/components/icons/trash';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useWatchlist, useWatchlistLists } from '@/hooks/use-watchlist';
import { useHoldings } from '@/hooks/use-holdings';
import { isOpenPosition } from '@/lib/holdings/open-position';
import {
  useScreenerViews,
  useCreateScreenerView,
  useUpdateScreenerView,
  useDeleteScreenerView,
  type ScreenerView,
} from '@/hooks/use-screener-views';
import { useAuth } from '@/hooks/use-auth';
import type { IndexId } from '@/lib/market-data/index-membership';

const INDEX_PILLS: [IndexId, string][] = [
  ['sp500', 'screenerSp500Label'],
  ['nasdaq100', 'screenerNasdaq100Label'],
  ['dow30', 'screenerDow30Label'],
];

export type ActiveView =
  | { type: 'all' }
  | { type: 'sp500' }
  | { type: 'nasdaq100' }
  | { type: 'dow30' }
  | { type: 'holdings' }
  | { type: 'watchlist'; listId: string | null }
  | { type: 'custom'; view: ScreenerView };

interface Props {
  activeView: ActiveView;
  onViewChange: (view: ActiveView) => void;
  totalCount?: number;
}

const pillBase =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap select-none';
const pillActive = 'bg-primary text-primary-foreground shadow-sm';
const pillInactive =
  'text-muted-foreground hover:text-foreground hover:bg-muted/60 border border-border/40 hover:border-border/70';

/** Inline rename input — uncontrolled so re-renders can't wipe the typed value */
function RenamePill({
  view,
  isActive,
  onDone,
  onError,
  onViewChange,
}: {
  view: ScreenerView;
  isActive: boolean;
  onDone: () => void;
  onError: () => void;
  onViewChange: (v: ActiveView) => void;
}) {
  const { t } = useTranslation('tools');
  const inputRef = useRef<HTMLInputElement>(null);
  const updateView = useUpdateScreenerView();
  const didSave = useRef(false);

  const save = async () => {
    if (didSave.current) return;
    didSave.current = true;
    const trimmed = (inputRef.current?.value ?? '').trim();
    if (trimmed && trimmed !== view.name) {
      // A failed rename reverts the pill, so say so rather than look saved.
      await updateView.mutateAsync({ id: view.id, name: trimmed }).catch(onError);
    }
    onDone();
  };

  return (
    <span
      className={cn(pillBase, isActive ? pillActive : pillInactive, 'gap-0 px-1.5')}
      onClick={() => onViewChange({ type: 'custom', view })}
    >
      <input
        ref={inputRef}
        autoFocus
        defaultValue={view.name}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          if (e.key === 'Escape') { didSave.current = true; onDone(); }
          e.stopPropagation();
        }}
        onClick={(e) => e.stopPropagation()}
        className="bg-transparent outline-none w-28 text-xs font-medium placeholder:text-current/40"
        maxLength={60}
        placeholder={t('screenerViewNamePlaceholderShort')}
      />
    </span>
  );
}

export function ScreenerViewBar({ activeView, onViewChange, totalCount }: Props) {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();
  const { data: watchlistItems = [] } = useWatchlist();
  const { data: watchlistLists = [] } = useWatchlistLists();
  const { data: allHoldings = [] } = useHoldings();
  // Fully sold positions keep their row at quantity 0; null quantity is a tracked holding.
  const holdings = allHoldings.filter(isOpenPosition);
  const { data: customViews = [] } = useScreenerViews();
  const createView = useCreateScreenerView();
  const deleteView = useDeleteScreenerView();

  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);

  const isActive = (v: ActiveView) => {
    if (v.type !== activeView.type) return false;
    if (v.type === 'watchlist' && activeView.type === 'watchlist') return v.listId === activeView.listId;
    if (v.type === 'custom' && activeView.type === 'custom') return v.view.id === activeView.view.id;
    return true;
  };

  const handleCreate = async () => {
    const name = t('screenerViewDefaultName', { count: customViews.length + 1 });
    setViewError(null);
    try {
      const view = await createView.mutateAsync({ name, tickers: [] });
      onViewChange({ type: 'custom', view });
      // Start rename mode immediately
      setRenamingId(view.id);
    } catch {
      setViewError(t('screenerViewSaveError'));
    }
  };

  const handleDelete = async (e: React.MouseEvent, view: ScreenerView) => {
    e.stopPropagation();
    if (activeView.type === 'custom' && activeView.view.id === view.id) {
      onViewChange({ type: 'sp500' });
    }
    setViewError(null);
    try {
      await deleteView.mutateAsync(view.id);
    } catch {
      setViewError(t('screenerViewDeleteError'));
    }
  };

  const activeWatchlistLabel = () => {
    if (activeView.type !== 'watchlist') return t('screenerWatchlistLabel');
    if (!activeView.listId) return t('screenerWatchlistLabel');
    return watchlistLists.find((l) => l.id === activeView.listId)?.name ?? t('screenerWatchlistLabel');
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {/* All */}
      <button
        onClick={() => onViewChange({ type: 'all' })}
        className={cn(pillBase, isActive({ type: 'all' }) ? pillActive : pillInactive)}
      >
        {t('screenerViewAll', { total: totalCount ?? '…' })}
      </button>

      {/* S&P 500, Nasdaq-100, Dow 30 */}
      {INDEX_PILLS.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onViewChange({ type: id })}
          className={cn(pillBase, isActive({ type: id }) ? pillActive : pillInactive)}
        >
          {t(label)}
        </button>
      ))}

      {/* My Holdings */}
      {isAuthenticated && holdings.length > 0 && (
        <button
          onClick={() => onViewChange({ type: 'holdings' })}
          className={cn(pillBase, isActive({ type: 'holdings' }) ? pillActive : pillInactive)}
        >
          {t('screenerMyHoldings')}
          <span className={cn('text-[11px] opacity-60', isActive({ type: 'holdings' }) ? 'text-primary-foreground' : 'text-muted-foreground')}>
            {holdings.length}
          </span>
        </button>
      )}

      {/* Watchlist */}
      {isAuthenticated && watchlistItems.length > 0 && (
        watchlistLists.length > 0 ? (
          <DropdownMenu open={watchlistOpen} onOpenChange={setWatchlistOpen}>
            <DropdownMenuTrigger asChild>
              <button className={cn(pillBase, activeView.type === 'watchlist' ? pillActive : pillInactive)}>
                {activeWatchlistLabel()}
                <ChevronDownIcon className="h-3 w-3 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuItem
                onClick={() => { onViewChange({ type: 'watchlist', listId: null }); setWatchlistOpen(false); }}
                className="text-xs"
              >
                {t('screenerAllWatchlists')}
                <span className="ml-auto text-[11px] text-muted-foreground">{new Set(watchlistItems.map((i) => i.symbol)).size}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {watchlistLists.map((list) => (
                <DropdownMenuItem
                  key={list.id}
                  onClick={() => { onViewChange({ type: 'watchlist', listId: list.id }); setWatchlistOpen(false); }}
                  className="text-xs"
                >
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ background: list.color ?? '#888' }} />
                  {list.name}
                  <span className="ml-auto text-[11px] text-muted-foreground">
                    {watchlistItems.filter((i) => i.list_id === list.id).length}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button
            onClick={() => onViewChange({ type: 'watchlist', listId: null })}
            className={cn(pillBase, isActive({ type: 'watchlist', listId: null }) ? pillActive : pillInactive)}
          >
            {t('screenerWatchlistLabel')}
          </button>
        )
      )}

      {/* Custom views */}
      {customViews.map((view) => {
        const active = isActive({ type: 'custom', view });
        if (renamingId === view.id) {
          return (
            <RenamePill
              key={view.id}
              view={view}
              isActive={active}
              onDone={() => setRenamingId(null)}
              onError={() => setViewError(t('screenerViewSaveError'))}
              onViewChange={onViewChange}
            />
          );
        }
        return (
          <div key={view.id} className="relative group flex items-center">
            <button
              onClick={() => onViewChange({ type: 'custom', view })}
              className={cn(pillBase, active ? pillActive : pillInactive, 'pr-14')}
            >
              {view.name}
              {view.tickers.length > 0 && (
                <span className={cn('text-[11px] opacity-60', active ? 'text-primary-foreground' : 'text-muted-foreground')}>
                  {view.tickers.length}
                </span>
              )}
            </button>

            {/* Pencil (rename) + delete menu — visible on hover or when active */}
            <div className={cn(
              'absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5',
              'opacity-0 group-hover:opacity-100 transition-opacity',
              active && 'opacity-100'
            )}>
              <button
                type="button"
                title={t('screenerRename')}
                onClick={(e) => { e.stopPropagation(); setRenamingId(view.id); }}
                className={cn(
                  'h-5 w-5 rounded flex items-center justify-center transition-colors',
                  active
                    ? 'text-primary-foreground/60 hover:text-primary-foreground hover:bg-white/15'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                )}
              >
                <EditIcon className="h-2.5 w-2.5" />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      'h-5 w-5 rounded flex items-center justify-center transition-colors',
                      active
                        ? 'text-primary-foreground/60 hover:text-primary-foreground hover:bg-white/15'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                    )}
                  >
                    <ChevronDownIcon className="h-2.5 w-2.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-32">
                  <DropdownMenuItem className="text-xs gap-2" onClick={() => setRenamingId(view.id)}>
                    <EditIcon className="h-3 w-3" /> {t('screenerRename')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-xs gap-2 text-destructive focus:text-destructive"
                    onClick={(e) => handleDelete(e, view)}
                  >
                    <TrashIcon className="h-3 w-3" /> {t('deepDiveDeleteButton')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        );
      })}

      {/* + New view */}
      {isAuthenticated && (
        <button
          onClick={handleCreate}
          disabled={createView.isPending}
          className={cn(pillBase, pillInactive, 'border-dashed')}
        >
          <PlusIcon className="h-3 w-3" />
          {createView.isPending ? t('screenerCreatingView') : t('screenerNewView')}
        </button>
      )}

      {viewError && (
        <p role="alert" className="basis-full text-xs text-destructive">{viewError}</p>
      )}
    </div>
  );
}
