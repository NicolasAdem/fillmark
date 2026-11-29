/**
 * Fonts. Geist Sans is preloaded (every page's text); Geist Mono is not (a few receipts and
 * labels), so it never competes with the landing page's first paint.
 */
import localFont from "next/font/local";

export { GeistSans } from "geist/font/sans";

export const GeistMono = localFont({
  src: "../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "monospace"],
  weight: "100 900",
});
