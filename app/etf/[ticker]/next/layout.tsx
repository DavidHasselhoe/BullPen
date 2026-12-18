import '../../../holdings/next/paper-night.css';
import '../../../stock/[ticker]/next/stock-next.css';

/** The new ETF page. Served at /etf/[ticker] while the Paper and Night preview is on (middleware.ts). */
export default function EtfNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
