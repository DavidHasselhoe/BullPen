import type { Metadata } from "next";
import '@/components/discover-next/subpages.css';

export const metadata: Metadata = {
  // Personal pages: a signed-out crawler gets an empty sign-in shell.
  robots: { index: false, follow: false },
  title: "Notifications",
};

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
