import '../../holdings/next/paper-night.css';

/** The new Watchlist. Served at /watchlist while the Paper and Night preview is on (middleware.ts). */
export default function WatchlistNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
