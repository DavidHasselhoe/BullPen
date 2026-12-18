import '../../../holdings/next/paper-night.css';

/** The new Screener. Served at /tools/screener while the Paper and Night preview is on (middleware.ts). */
export default function ScreenerNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
