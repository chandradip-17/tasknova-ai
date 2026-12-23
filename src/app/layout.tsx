import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { themeScript } from "@/components/ui/theme";
import { SITE_URL } from "@/core/public-env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "TASKNOVA: turn intentions into achievements", template: "%s | TASKNOVA" },
  description: "TASKNOVA turns ambitious goals into achievable daily actions: plans you approve, priorities that explain themselves and a schedule that fits your real day.",
  icons: { icon: { url: "/icon.svg", type: "image/svg+xml" }, apple: "/apple-icon.png" },
  openGraph: { title: "TASKNOVA", siteName: "TASKNOVA", description: "Your goals deserve more than a checklist.", type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0a0e1b" }, { media: "(prefers-color-scheme: light)", color: "#f5f6fb" }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html data-scroll-behavior="smooth" lang="en" data-theme="dark" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <a href="#main" className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
        <MotionConfig reducedMotion="user">
          {children}
          <Toaster />
        </MotionConfig>
      </body>
    </html>
  );
}
