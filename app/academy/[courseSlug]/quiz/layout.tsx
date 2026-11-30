import type { Metadata } from 'next';

// A course's final quiz needs an account (app/academy/layout.tsx), so a crawler
// gets the sign-in wall: kept out of the index now that free courses are indexed,
// with its own canonical rather than the course's, which it would otherwise inherit.
export async function generateMetadata({ params }: { params: Promise<{ courseSlug: string }> }): Promise<Metadata> {
  const { courseSlug } = await params;
  return { robots: { index: false, follow: true }, alternates: { canonical: `/academy/${courseSlug}/quiz` } };
}

export default function QuizLayout({ children }: { children: React.ReactNode }) {
  return children;
}
