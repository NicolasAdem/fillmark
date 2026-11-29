/**
 * Fonts: Geist Sans and Geist Mono (SIL OFL 1.1, see app/_fonts/OFL.txt), subset to Latin
 * and Latin Extended-A plus common punctuation, so each file is about 39 KB instead of 70.
 * Text outside the subset falls back to the system font. Sans is preloaded (every page's
 * text); Mono is not (receipts and labels only).
 *
 * Regenerate after a geist upgrade (fonttools: `pip install fonttools brotli`):
 *   pyftsubset node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2 \
 *     --unicodes="U+0000-017F,U+0192,U+0218-021B,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0301,U+0303,U+0308,U+1E9E,U+2000-206F,U+2070-209F,U+20AC,U+2122,U+2190-2199,U+2212,U+2215,U+2248,U+2260,U+2264-2265,U+FEFF,U+FFFD" \
 *     --layout-features='*' --flavor=woff2 --output-file=app/_fonts/Geist-Latin.woff2
 *   (same for geist-mono/GeistMono-Variable.woff2 -> app/_fonts/GeistMono-Latin.woff2)
 */
import localFont from "next/font/local";

export const GeistSans = localFont({
  src: "./_fonts/Geist-Latin.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

export const GeistMono = localFont({
  src: "./_fonts/GeistMono-Latin.woff2",
  variable: "--font-geist-mono",
  preload: false,
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "monospace"],
  weight: "100 900",
});
