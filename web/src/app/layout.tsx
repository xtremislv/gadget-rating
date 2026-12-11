import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { SessionProvider } from "@/components/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gadget Rating",
  description: "A shared gadget bench. Add gadgets by link and rate them on Aesthetics, Visuals, Value for Money, TAM, Talking Points and Freshness.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f6f3ee" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Suspense fallback={<div className="loading">Loading…</div>}>
          <SessionProvider>{children}</SessionProvider>
        </Suspense>
      </body>
    </html>
  );
}
