import type { Metadata } from "next";

export const metadata: Metadata = {
  // Personal pages: a signed-out crawler gets an empty sign-in shell.
  robots: { index: false, follow: false },
  title: "My Holdings",
  description: "Track your portfolio positions, performance, and risk in real time.",
};

export default function HoldingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
