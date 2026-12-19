import type { Metadata } from 'next';
import { LeaderboardNext } from '@/components/academy-next/LeaderboardNext';

export const metadata: Metadata = { title: 'Academy Leaderboard' };

export default function LeaderboardNextPage() {
  return <LeaderboardNext />;
}
