import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

const SITE_URL = 'https://marwadi-ai-saathi.vercel.app';
const SITE_TITLE = 'AI Saathi — Hathai Ram & Gyanu Bai | Marwadi Voice AI';
const SITE_DESCRIPTION =
  'खम्मा घणी सा! Meet Hathai Ram & Gyanu Bai — authentic Jodhpuri Marwadi real-time voice AI companions with 60fps lip-sync avatars, live Google Search research, and a glowing Mehrangarh Fort experience. Created by Payal Deora.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'AI Saathi — आपका मारवाड़ी बातों वाला साथी',
  description: SITE_DESCRIPTION,
  authors: [{ name: 'Payal Deora' }],
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'Marwadi AI Saathi',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: 'hi_IN',
    images: [
      {
        url: '/mehrangarh-fort.jpg',
        width: 1280,
        height: 720,
        alt: 'Mehrangarh Fort & Jaswant Thada at sunset — Marwadi AI Saathi by Payal Deora',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/mehrangarh-fort.jpg'],
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png' }],
    other: [
      {
        url: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        url: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hi" className="h-full">
      <head>
        <link rel="preload" href="/greeting-male.wav" as="audio" type="audio/wav" />
      </head>
      <body className="h-full min-h-screen antialiased">
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
