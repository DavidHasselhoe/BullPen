// The landing page in Paper and Night: the same page as the live one with the new hero and look.
import LandingPage from '../page';
import '@/components/landing/landing-styles.css';
import '@/components/landing/landing-next.css';

export { metadata } from '../page';

export default function LandingPageNext({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  return LandingPage({ searchParams, next: true });
}
