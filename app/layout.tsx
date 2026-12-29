import type { Metadata, Viewport } from 'next';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

export const metadata: Metadata = {
  title: 'AI Saathi — आपका मारवाड़ी बातों वाला साथी',
  description:
    'अपनी मारवाड़ी और हिन्दी बोली में बात करें। रियल-टाइम लिप-सिंक अवतार और गर्मजोशी भरी आवाज़ के साथ AI Saathi आपका अपना साथी है।',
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
      <body className="h-full min-h-screen antialiased">{children}</body>
    </html>
  );
}
