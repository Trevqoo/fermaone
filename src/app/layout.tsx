import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { FermaProvider } from '@/components/providers/FermaProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FermaOne — Gestion intelligente d’élevage et de ferme',
  description:
    'Une plateforme intelligente pour gérer troupeaux, équipes, alimentation, santé animale, stocks, ventes et performance financière.',
  manifest: '/manifest.json',
  icons: {
    icon: '/brand/fermaone-icon.svg',
    apple: '/brand/fermaone-icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#174B3A',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <FermaProvider>{children}</FermaProvider>
      </body>
    </html>
  );
}
