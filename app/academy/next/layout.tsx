import '../../holdings/next/paper-night.css';

/** The new Academy. Served at /academy while the Paper and Night preview is on (middleware.ts). */
export default function AcademyNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
