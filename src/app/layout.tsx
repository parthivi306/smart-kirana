import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import "./globals.css";
const baloo = Baloo_2({ subsets: ["devanagari", "latin"], weight: ["600", "700"], variable: "--font-baloo" });
const mukta = Mukta({ subsets: ["devanagari", "latin"], weight: ["400", "600", "700"], variable: "--font-mukta" });
export const metadata: Metadata = { title: "Smart Kirana", description: "बोलकर दुकान का खाता", other: { google: "notranslate" }, manifest: "/manifest.webmanifest", icons: { icon: "/icon.svg", apple: "/icon-192.png" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1b2a6b", viewportFit: "cover" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="hi" translate="no" className={`notranslate ${baloo.variable} ${mukta.variable}`}><body>{children}</body></html>;
}
