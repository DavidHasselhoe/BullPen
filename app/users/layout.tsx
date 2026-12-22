import type { Metadata } from "next";
import '@/components/discover-next/subpages.css';

export const metadata: Metadata = {
  title: "Browse Members",
  description: "Find investors with public profiles on BullPen.",
  robots: { index: false, follow: false },
};

export default function UsersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
