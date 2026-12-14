import { useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { createBrowserClient } from '@/lib/supabase/client';

/** Merges `patch` into users.settings. Throws, so the caller can undo its change and say so. */
export async function saveSetting(userId: string, patch: Record<string, unknown>) {
  const supabase = createBrowserClient();
  const { data: row, error } = await supabase.from('users').select('settings').eq('id', userId).single();
  if (error) throw error;
  const { error: saveError } = await supabase
    .from('users')
    .update({ settings: { ...((row?.settings as Record<string, unknown>) ?? {}), ...patch } })
    .eq('id', userId);
  if (saveError) throw saveError;
  window.dispatchEvent(new Event('auth:refresh'));
}

/** A view choice remembered on the account. It changes at once either way: only remembering it can fail. */
export function useSavedChoice<T extends string>(key: string, options: readonly [T, ...T[]]) {
  const { user } = useAuth();
  const [picked, setPicked] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const saved = (user?.settings as Record<string, unknown> | undefined)?.[key];
  const value = picked ?? options.find((o) => o === saved) ?? options[0];
  const pick = (next: T) => {
    if (next === value || !user) return;
    setPicked(next);
    setFailed(false);
    saveSetting(user.id, { [key]: next }).catch(() => setFailed(true));
  };
  return { value, pick, failed };
}
