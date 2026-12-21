import '../../../holdings/next/paper-night.css';

/** The new Heatmap. Served at /tools/heatmap while the Paper and Night preview is on (middleware.ts). */
export default function NextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
