import { GeistSans } from "geist/font/sans";
import Script from "next/script";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = { title: "Wholesaling CRM", description: "Acquisitions, dispositions and closing in one live workspace.", manifest: base + "/manifest.webmanifest",
  icons: { icon: base + "/icon-192.png", apple: base + "/icon-192.png" }, appleWebApp: { capable: true, title: "Deals" } };
export const viewport: Viewport = { themeColor: "#0f5e49" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={GeistSans.variable}><body className="font-sans antialiased"><Script src={`${base}/config.js`} strategy="beforeInteractive" />{children}</body></html>;
}
