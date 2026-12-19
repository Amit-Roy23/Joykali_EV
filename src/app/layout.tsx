import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/providers";
import { ServiceWorkerRegister } from "@/components/swRegister";
import { TRANSLATE_GUARD } from "@/lib/translateGuard";

// Fonts are shipped with the app (variable-weight files in ./fonts, SIL Open Font Licence) instead of
// being downloaded from Google Fonts during the build: a Google Fonts hiccup used to fail the Vercel build.
const sans = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", variable: "--font-sans", display: "swap" });
const display = localFont({ src: "./fonts/sora-latin-wght-normal.woff2", weight: "100 800", variable: "--font-display", display: "swap" });
const mono = localFont({ src: "./fonts/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: {
    default: "Joykali EV Mobility",
    template: "%s · Joykali EV",
  },
  description:
    "Joykali EV Mobility — sales, dealer network, inventory, incentive schemes and payroll in one place.",
  applicationName: "Joykali EV",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png?v=2", apple: "/icons/apple-touch-icon.png?v=2" },
  appleWebApp: { capable: true, title: "Joykali EV", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d47a1",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <head>
        {/* keeps screens working when the phone translates the page (e.g. to Bengali) */}
        <script dangerouslySetInnerHTML={{ __html: TRANSLATE_GUARD }} />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
