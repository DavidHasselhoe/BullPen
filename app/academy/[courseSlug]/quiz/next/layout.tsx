import '../../../../holdings/next/paper-night.css';
import { LessonLookNext } from '@/components/academy/lesson-look';

/** A course's final quiz in Paper and Night. Served at its own address while the preview is on (middleware.ts). */
export default function QuizNextLayout({ children }: { children: React.ReactNode }) {
  return <LessonLookNext>{children}</LessonLookNext>;
}
