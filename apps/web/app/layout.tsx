import type { Metadata } from 'next';
import Link from 'next/link';
import { WEB_ANALYTICS_TOKEN } from '../lib/flags';
import { SITE_ORIGIN } from '../lib/seo';
import { SITE, SITE_NAME } from '../lib/site';
import { COMMUNITY } from '../lib/community';
import { LEGAL_LINKS } from '../lib/legal';
import { BEACON_SRC, beaconConfig } from '../lib/web-analytics';
import { AccountButton } from '../components/account-button';
import { AchievementCelebration } from '../components/achievement-celebration';
import { HabitChip } from '../components/habit-chip';
import { PreviewBanner } from '../components/preview-banner';
import './globals.css';

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE.description,
  icons: { icon: '/favicon.svg' },
  // Relative card paths resolve against production in every build (lib/seo.ts).
  metadataBase: new URL(SITE_ORIGIN),
  openGraph: {
    siteName: SITE_NAME,
    type: 'website',
    images: [{ url: '/og/site.jpg', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image' },
};

const beacon = beaconConfig(WEB_ANALYTICS_TOKEN);

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <PreviewBanner />
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="font-display text-xl font-semibold tracking-tight">
            {SITE.wordmark[0]}
            <span className="glow-text">{SITE.wordmark[1]}</span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-6 text-sm text-muted">
            <Link href="/#courses" className="hover:text-ink">
              Courses
            </Link>
            <Link href="/pricing" className="hover:text-ink">
              Pricing
            </Link>
            <HabitChip />
            <AccountButton />
          </nav>
        </header>
        <main id="main" className="flex-1">
          {children}
        </main>
        <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-4 px-6 py-10 text-sm text-faint">
          <p>
            {SITE.tagline} Progress is saved on this device, and in your account once you sign in.
          </p>
          <nav aria-label="About this site" className="flex flex-wrap gap-x-5 gap-y-2">
            {LEGAL_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-ink">
                {link.label}
              </Link>
            ))}
            {COMMUNITY && (
              <a href={COMMUNITY.href} rel="noopener" className="hover:text-ink">
                Community
              </a>
            )}
          </nav>
        </footer>
        <AchievementCelebration />
        {beacon && <script defer src={BEACON_SRC} data-cf-beacon={beacon} />}
      </body>
    </html>
  );
}
