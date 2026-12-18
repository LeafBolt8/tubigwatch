import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { Inter } from 'next/font/google';

import RegisterSW from '@/components/register-sw';

import { Analytics } from '@vercel/analytics/next';

import InstallPrompt from '@/components/install-prompt';

import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  // Required so the generated OG image routes resolve to absolute public URLs instead of localhost.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://tubigwatch.vercel.app'),
  title: 'TubigWatch',
  description: 'Metro Manila water outage tracker',
  manifest: '/manifest.json',
  applicationName: 'TubigWatch',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    siteName: 'TubigWatch',
    locale: 'en_PH',
    type: 'website',
  },
};

// Matches the body background in globals.css, so a mobile browser's chrome does not flash a
// different colour while the page paints. Next 15 reads this from the viewport export only.
export const viewport: Viewport = {
  themeColor: '#f8fafc',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased`}>
        {children}
        <RegisterSW />
        <Analytics />
        <InstallPrompt />
      </body>
    </html>
  );
}
