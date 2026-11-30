import type { Metadata } from "next";

export const metadata: Metadata = {
  // Personal pages: a signed-out crawler gets an empty sign-in shell.
  robots: { index: false, follow: false },
  title: "Watchlist",
  description: "Track your favourite stocks with live prices, sparklines, and earnings countdowns.",
};

export default function WatchlistLayout({ children }: { children: React.ReactNode }) {
  return children;
}
