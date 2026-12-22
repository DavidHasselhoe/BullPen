import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LandingClient } from '@/components/landing/LandingClient';
import { getCurrentUserId } from '@/lib/auth/server-session';
import { getLandingEconomy } from '@/lib/landing/economy-snapshot';
import { getLandingAcademy, getLandingBrief } from '@/lib/landing/live-cards';
import { getLandingStocks } from '@/lib/landing/stock-answers';
import { JsonLd } from '@/components/seo/JsonLd';
import { PRICING } from '@/lib/billing/entitlements';
import { SITE_URL } from '@/lib/site';

const DESCRIPTION =
  "Every stock in plain English, and the reason behind the big moves. Built for people who aren't finance people. Free plan, no card required.";

/**
 * The app itself for search engines and AI assistants: what it is and what it
 * costs. Prices come from PRICING, the numbers the upgrade page and Stripe
 * use ($12 a month, $108 a year), so the schema can't drift into a stale or
 * "$9 a month" price. No rating: we have none to cite.
 */
const proOffer = (name: string, price: number, unitCode: 'MON' | 'ANN') => ({
  '@type': 'Offer',
  name,
  price: String(price),
  priceCurrency: PRICING.currency,
  priceSpecification: {
    '@type': 'UnitPriceSpecification',
    price: String(price),
    priceCurrency: PRICING.currency,
    referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode },
  },
});
const APP_JSON_LD = {
  '@type': 'WebApplication',
  name: 'BullPen Invest',
  alternateName: 'BullPen',
  url: SITE_URL,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web',
  description: DESCRIPTION,
  offers: [
    { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: PRICING.currency },
    proOffer('Pro, monthly', PRICING.proMonthly, 'MON'),
    proOffer('Pro, yearly', PRICING.proAnnualPerMonth * 12, 'ANN'),
  ],
};

export const metadata: Metadata = {
  // The full name: plain "BullPen" is shared with Bullpen Capital and Bullpen.fi.
  title: { absolute: 'BullPen Invest: investing, explained for you' },
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: 'BullPen Invest: investing, explained for you',
    description:
      'Every stock in plain English, and the reason behind the big moves. No finance degree, no jargon, no guessing.',
    url: '/',
    siteName: 'BullPen',
    type: 'website',
  },
};

export default async function LandingPage({
  searchParams,
  next = false,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
  /** The Paper and Night preview (app/next/page.tsx). */
  next?: boolean;
}) {
  // Recurring signed-in visitors want the dashboard, not the pitch — redirect
  // server-side (before any HTML renders, no client-side flash of the
  // marketing page first) unless ?view=landing is explicitly requested, e.g.
  // to grab a shareable link or check the FAQ/Features sections while signed
  // in (those exist only as anchors on this page, not separate routes).
  const { view } = await searchParams;
  if (view !== 'landing') {
    const userId = await getCurrentUserId();
    if (userId) redirect('/dashboard');
  }

  const [economy, stocks, academy, brief] = await Promise.all([
    getLandingEconomy(),
    ...(next ? [getLandingStocks(), getLandingAcademy(), getLandingBrief()] as const : []),
  ]);
  return (
    <>
      <JsonLd data={APP_JSON_LD} />
      <LandingClient economy={economy} stocks={stocks} academy={academy} brief={brief} />
    </>
  );
}
