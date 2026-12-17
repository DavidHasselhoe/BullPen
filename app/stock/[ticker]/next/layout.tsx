import '../../../holdings/next/paper-night.css';
import './stock-next.css';

/** The new stock page. Served at /stock/[ticker] while the Paper and Night preview is on (middleware.ts). */
export default function StockNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
