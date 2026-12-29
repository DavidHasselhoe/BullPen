// The landing page in Paper and Night: the same page as the live one with the new hero and look.
import type { Metadata } from 'next';
import LandingPage, { metadata as liveMetadata } from '../page';
import { alt, contentType, size } from '../opengraph-image';
import '@/components/landing/landing-styles.css';
import '@/components/landing/landing-next.css';

// app/opengraph-image.tsx only attaches itself to app/page.tsx: here the share picture has to be named.
export const metadata: Metadata = {
  ...liveMetadata,
  openGraph: { ...liveMetadata.openGraph, images: [{ url: '/opengraph-image', alt, type: contentType, ...size }] },
};

export default function LandingPageNext({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  return LandingPage({ searchParams, next: true });
}
