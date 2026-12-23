'use client';

import { Logo } from './Atoms';
import { Icon, type IconName } from './Icon';
import { CookieSettingsButton } from '@/components/cookie-consent/CookieSettingsButton';

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: 'Product',
    links: [
      // Rooted at / so they work from every page this footer sits on. Daily
      // Brief, Ask Bull and Screener pointed at anchors no section ever had.
      { label: 'Features', href: '/#features' },
      { label: 'Pricing', href: '/#pricing' },
      { label: 'Roadmap', href: '/roadmap' },
      { label: 'Changelog', href: '/changelog' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Help center', href: '/help' },
      { label: 'Glossary', href: '/glossary' },
      // The crawl path to every stock page: see lib/market-data/stock-directory.ts.
      { label: 'Stocks by sector', href: '/stocks' },
      // The crawl paths to every member and fund page; both lists render on the server.
      { label: 'Politician stock trades', href: '/discover/politicians' },
      { label: 'Hedge fund holdings', href: '/discover/institutions' },
    ],
  },
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms', href: '/terms' },
      { label: 'Privacy', href: '/privacy' },
      { label: 'Cookies', href: '/cookies' },
      { label: 'Accessibility', href: '/accessibility' },
      { label: 'Disclosures', href: '/disclosures' },
      { label: 'Security', href: '/security' },
      { label: 'Copyright', href: '/dmca' },
    ],
  },
];

const SOCIALS: { icon: IconName; label: string; href: string }[] = [
  { icon: 'discord', label: 'Discord', href: 'https://discord.gg/whDqmFvEdF' },
  { icon: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/bullpeninvest/' },
];

export function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '60px 0 32px', position: 'relative', background: 'var(--bg-2)' }}>
      <div className="wrap">
        <div className="footer-grid" style={{ display: 'grid', gridTemplateColumns: '2fr repeat(4, 1fr)', gap: 40, marginBottom: 48 }}>
          <div style={{ maxWidth: 320 }}>
            <Logo />
            <p style={{ margin: '16px 0 20px', fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.55 }}>
              The stock research app for beginners who don&apos;t want to stay beginners.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              {SOCIALS.map((s) => (
                <a
                  key={s.icon}
                  href={s.href}
                  aria-label={s.label}
                  target={s.href.startsWith('http') ? '_blank' : undefined}
                  rel={s.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    color: 'var(--fg-muted)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 200ms',
                  }}
                  className="footer-social"
                  // Ink on hover, not emerald: a link isn't a gain (One Signal Rule).
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--surface-2)';
                    e.currentTarget.style.color = 'var(--fg)';
                    e.currentTarget.style.borderColor = 'var(--border-strong)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'var(--surface)';
                    e.currentTarget.style.color = 'var(--fg-muted)';
                    e.currentTarget.style.borderColor = 'var(--border)';
                  }}
                >
                  <Icon name={s.icon} size={15} />
                </a>
              ))}
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              {/* Sentence case: DESIGN.md keeps uppercase tracking for status pills only. */}
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--fg)',
                  marginBottom: 14,
                }}
              >
                {col.title}
              </div>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                {col.links.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href}
                      className="footer-link"
                      style={{ fontSize: 14, color: 'var(--fg-muted)', transition: 'color 150ms' }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = 'var(--fg)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = 'var(--fg-muted)';
                      }}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
                {col.title === 'Legal' && (
                  <li>
                    <CookieSettingsButton
                      className="footer-link transition-colors hover:text-[var(--fg)]!"
                      style={{ fontSize: 14, color: 'var(--fg-muted)', textAlign: 'left' }}
                    />
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 28,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--fg-dim)',
          }}
        >
          <span>© 2026 Hasselø BullPen. All rights reserved.</span>
          <span style={{ maxWidth: 600, textAlign: 'right' }}>
            BullPen is not a registered investment advisor. Content is informational only and not financial advice. Prices are
            real-time for S&amp;P 500 stocks; others can be up to 15 minutes delayed.
          </span>
        </div>
      </div>
    </footer>
  );
}
