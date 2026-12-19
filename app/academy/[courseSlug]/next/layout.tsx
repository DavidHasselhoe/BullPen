import '../../../holdings/next/paper-night.css';

/** The new course page. Served at /academy/<course> while the Paper and Night preview is on (middleware.ts). */
export default function CourseNextLayout({ children }: { children: React.ReactNode }) {
  return <div className="paper-night">{children}</div>;
}
