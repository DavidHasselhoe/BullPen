/** Shared formatter for institutional-holdings USD figures — used by both the
 *  holdings table and the allocation chart, so a $B/$M threshold change only
 *  has to happen in one place. */
export function fmtUsd(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  return `$${n.toLocaleString('en-US')}`;
}

/** A 13F period of report, "2026-06-30" to "Q2 2026". */
export function quarterLabel(iso: string): string {
  const [year, month] = iso.split('-').map(Number);
  if (!year || !month) return iso;
  return `Q${Math.floor((month - 1) / 3) + 1} ${year}`;
}

/** Share counts run to nine digits on a big fund — compact them, since the
 *  exact count is secondary to the position's weight. */
export function fmtShares(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B shares`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M shares`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(0)}K shares`;
  return `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })} shares`;
}

/** "Berkshire Hathaway Inc" -> "Berkshire Hathaway": the SEC filer name
 *  without its legal-form suffix, for prose and lists aimed at beginners. */
export function shortFundName(name: string): string {
  return name.replace(/,?\s+(Inc|LLC|L\.?P|Ltd|Corp)\.?$/i, '');
}
