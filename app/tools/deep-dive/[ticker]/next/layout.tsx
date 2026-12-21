import '../../../../holdings/next/paper-night.css';

/** The new Deep Dive report. Served at /tools/deep-dive/[ticker] while the Paper and Night preview is on (middleware.ts). */
export default function NextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
