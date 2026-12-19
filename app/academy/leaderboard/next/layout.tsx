import '../../../holdings/next/paper-night.css';

/** The new leaderboard. Served at /academy/leaderboard while the Paper and Night preview is on (middleware.ts). */
export default function LeaderboardNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
