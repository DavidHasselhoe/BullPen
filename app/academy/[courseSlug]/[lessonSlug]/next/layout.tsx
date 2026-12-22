import '../../../../holdings/next/paper-night.css';
import { LessonLookNext } from '@/components/academy/lesson-look';

/** A lesson in Paper and Night. Served at its own address while the preview is on (middleware.ts). */
export default function LessonNextLayout({ children }: { children: React.ReactNode }) {
  return <LessonLookNext>{children}</LessonLookNext>;
}
