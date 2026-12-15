import './paper-night.css';

/** The new Holdings page. Served at /holdings while the Paper and Night preview is on (middleware.ts). */
export default function HoldingsNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
