import { permanentRedirect } from 'next/navigation';

/** No hub of its own: the Investing Ideas cards live on /discover. Without this, the parent of every idea page was a 404. */
export default function IdeasIndexPage() {
  permanentRedirect('/discover');
}
