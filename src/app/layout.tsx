import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Inter } from "next/font/google";
import { Providers } from "./providers";
import { session, sessionName } from "@/lib/access";
import Header from "@/components/layout/Header";
import OfflineBanner from "@/components/layout/OfflineBanner";
import DynamicTitle from "@/components/layout/DynamicTitle";
import MobileAppHandler from "@/components/layout/MobileAppHandler";
import MobileBottomNav from "@/components/layout/MobileBottomNav";
import PullToRefresh from "@/components/layout/PullToRefresh";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/react";
import { colorVariables } from "@/lib/designTokens";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "A🏃lpha",
  description: "Momentum-based Portfolio Dashboard with Analytics",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let initialUnlockedUntil = 0;
  if (process.env.OUTPUT !== "export") {
    const token = (await cookies()).get(sessionName)?.value;
    const active = token ? await session(token).catch(() => null) : null;
    initialUnlockedUntil = active?.expires ?? 0;
  }

  return (
    <html lang="en" data-theme="dark" style={colorVariables} className={`dark ${inter.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Providers initialUnlockedUntil={initialUnlockedUntil}>
            <MobileAppHandler />
            <DynamicTitle />
            <div className="flex flex-col h-dvh overflow-hidden">
                <Header />
                {/* Offline banner: shown when device has no network (Capacitor Network plugin) */}
                <OfflineBanner />
                <div className="page-scroll scroll-smooth">
                    <PullToRefresh>
                      <main className="page-frame pt-[var(--title-gap)] pb-[var(--gutter)]">
                          {children}
                      </main>
                    </PullToRefresh>
                </div>
                {/* Mobile bottom tab navigation */}
                <MobileBottomNav />
            </div>
            <SpeedInsights />
            <Analytics />
        </Providers>
      </body>
    </html>
  );
}
