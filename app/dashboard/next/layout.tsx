import '../../holdings/next/paper-night.css';

/** The new Home. Served at /dashboard while the Paper and Night preview is on (middleware.ts). */
export default function DashboardNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
