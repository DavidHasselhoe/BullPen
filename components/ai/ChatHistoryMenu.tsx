'use client';

import { useState } from 'react';
import { TrashIcon } from '@/components/icons/trash';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UIMessage } from 'ai';
import { Input } from '@/components/ui/input';
import { useIntlLocale } from '@/hooks/use-intl-locale';
import { cn } from '@/lib/utils';

interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

const LIST_KEY = ['ai-conversations-list'];
/** Past this many chats, scrolling stops being a way to find one. */
const SEARCH_FROM = 20;

interface ChatHistoryMenuProps {
  conversationId: string;
  onSelect: (id: string, messages: UIMessage[]) => void;
  /** Reselecting the open chat: nothing to load. */
  onClose: () => void;
  /** Called before the request, so a reply still streaming can't save the chat back. */
  onBeforeDelete: (id: string) => void;
  onDeleted: (id: string) => void;
}

/** Mounted only while open, so the search text and a half-confirmed delete reset on close. */
export function ChatHistoryMenu({ conversationId, onSelect, onClose, onBeforeDelete, onDeleted }: ChatHistoryMenuProps) {
  const { t } = useTranslation('ai');
  const locale = useIntlLocale();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: history, isLoading, isError } = useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      const res = await fetch('/api/ai/conversations');
      if (!res.ok) throw new Error('Failed to load chat history');
      const json = await res.json();
      return (json.conversations ?? []) as ConversationSummary[];
    },
    // Refreshed on every open, so the chat you just had is listed.
    staleTime: 0,
    retry: false,
  });

  const select = async (id: string) => {
    if (id === conversationId) return onClose();
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/ai/conversations/${id}`);
      if (!res.ok) throw new Error();
      const json = await res.json();
      onSelect(id, json.conversation?.messages ?? []);
    } catch {
      setError(t('sidePanelHistoryLoadFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    setBusyId(id);
    setError(null);
    onBeforeDelete(id);
    try {
      const res = await fetch(`/api/ai/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      queryClient.setQueryData<ConversationSummary[]>(LIST_KEY, (list) => list?.filter((c) => c.id !== id));
      onDeleted(id);
    } catch {
      setError(t('sidePanelHistoryDeleteFailed'));
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  const query = filter.trim().toLowerCase();
  const shown = query ? history?.filter((c) => c.title.toLowerCase().includes(query)) : history;
  const note = isLoading
    ? t('sidePanelHistoryLoading')
    : !history?.length
      ? t('sidePanelHistoryEmpty')
      : !shown?.length
        ? t('sidePanelHistoryNoMatches')
        : null;

  return (
    // ph-no-capture: a title is the start of the user's question, and PostHog
    // autocapture sends the text of any clicked button.
    <div className="bull-history ph-no-capture absolute top-16 right-4 z-30 w-72 max-h-80 overflow-y-auto rounded-lg border border-border/40 bg-background shadow-lg py-1.5">
      {(history?.length ?? 0) > SEARCH_FROM && (
        <div className="px-2 pb-1.5">
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t('sidePanelHistorySearch')}
            aria-label={t('sidePanelHistorySearch')}
            className="h-9"
          />
        </div>
      )}
      {(error || isError) && (
        <p role="alert" className="px-3 py-2 text-xs text-destructive">{error ?? t('sidePanelHistoryListFailed')}</p>
      )}
      {note && !isError && <div className="px-3 py-4 text-xs text-muted-foreground text-center">{note}</div>}
      {shown?.map((c) => (
        <div key={c.id} className={cn('flex items-center transition-colors hover:bg-muted/40', c.id === conversationId && 'bg-muted/30')}>
          <button
            type="button"
            onClick={() => select(c.id)}
            disabled={busyId === c.id}
            className="min-w-0 flex-1 px-3 py-2 text-left text-xs disabled:opacity-50"
          >
            <span className="block font-mono text-xs text-muted-foreground">
              {new Date(c.updated_at).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}
            </span>
            {/* clamp-ok: a conversation title in a one-line list row; full title on hover */}
            <span className="block text-foreground/90 truncate" title={c.title}>{c.title}</span>
          </button>
          {/* Two clicks: the first arms it, the second deletes. Moving focus away disarms it. */}
          <button
            type="button"
            onClick={() => (confirmId === c.id ? remove(c.id) : setConfirmId(c.id))}
            onBlur={() => setConfirmId((id) => (id === c.id ? null : id))}
            disabled={busyId === c.id}
            aria-label={confirmId === c.id ? undefined : t('sidePanelHistoryDelete', { title: c.title })}
            className={cn(
              'mr-1 flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md px-2 text-xs font-medium transition-colors disabled:opacity-50',
              confirmId === c.id ? 'text-destructive hover:bg-destructive/10' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {confirmId === c.id ? t('sidePanelHistoryDeleteConfirm') : <TrashIcon className="h-4 w-4" aria-hidden />}
          </button>
        </div>
      ))}
    </div>
  );
}
