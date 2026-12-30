import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Shell from './Shell';

import { colors, colorVariables } from '@/lib/designTokens';
import './globals.css';
export const dynamic = 'force-dynamic';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'A🏃lpha',
  description: 'Momentum-based Portfolio Dashboard with Analytics',
};

export const viewport: Viewport = {
  themeColor: colors['bg-primary'],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={colorVariables} className={`dark ${inter.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
