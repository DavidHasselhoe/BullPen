import '../../../holdings/next/paper-night.css';
import '../../../stock/[ticker]/next/stock-next.css';

/** The new asset page. Served at /asset/[slug] while the Paper and Night preview is on (middleware.ts). */
export default function AssetNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
