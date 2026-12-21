import '../../../holdings/next/paper-night.css';
import { ToolLookNext } from '@/components/tools/ToolHeader';

/** The new Dividend Calculator: the shared tool frame in the new look. Served at /tools/dividend while the Paper and Night preview is on (middleware.ts). */
export default function NextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night"><ToolLookNext>{children}</ToolLookNext></div>;
}
