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
