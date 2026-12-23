export interface SyncResult {
  success: boolean;
  synced: number;
  accounts: number;
  /** Synced holdings now at 0 because the broker no longer has them. */
  sold?: string[];
  /** Holdings the user typed in, left as they were. */
  kept?: string[];
  /** Accounts we could not read this time. */
  failedAccounts?: number;
  error?: string;
}

const list = (s: string[]) => (s.length < 2 ? s.join('') : `${s.slice(0, -1).join(', ')} and ${s[s.length - 1]}`);

/** What a sync did besides importing, in plain words. Null when there is nothing to add. */
export function syncNote({ sold = [], kept = [], failedAccounts = 0 }: SyncResult): string | null {
  const out: string[] = [];
  if (sold.length) out.push(`${list(sold)} ${sold.length === 1 ? 'is' : 'are'} no longer at your broker, so we marked ${sold.length === 1 ? 'it' : 'them'} as sold.`);
  if (kept.length) out.push(`You had already added ${list(kept)} yourself, so we kept your version. To use your broker's numbers, remove ${kept.length === 1 ? 'it' : 'them'} from My Holdings and sync again.`);
  if (failedAccounts) out.push(`We could not read ${failedAccounts} of your accounts, so some holdings may be out of date. Try again in a few minutes.`);
  return out.length ? out.join(' ') : null;
}
