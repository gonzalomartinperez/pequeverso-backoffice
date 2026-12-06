import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { currentPreferences } from "#server/preferences.ts";
import { es } from "#shared/i18n/es.ts";
import { THEME_COLOR } from "#shared/tokens/theme-color.ts";
import "./globals.css";

export const metadata: Metadata = {
  title: es.common.siteTitle,
  description: es.common.siteDescription,
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The canvas of each scheme, generated from the tokens (a browser needs a literal here).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Theme and density come from cookies, so the first byte already has them (no pre-paint script).
  // `system` resolves in CSS through prefers-color-scheme.
  const { theme, density } = await currentPreferences();
  preload("/fonts/nunito-sans-latin-wght-29e38904.woff2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "",
  });
  preload("/fonts/fraunces-latin-wght-7f9d191d.woff2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "",
  });
  return (
    <html lang="es" data-theme={theme} data-density={density}>
      <body>{children}</body>
    </html>
  );
}
