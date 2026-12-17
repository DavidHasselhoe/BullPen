import '../../holdings/next/paper-night.css';

/** The new Discover. Served at /discover while the Paper and Night preview is on (middleware.ts). */
export default function DiscoverNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
