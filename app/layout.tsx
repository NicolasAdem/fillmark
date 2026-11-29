import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { ErrorReporter } from "@/components/ui/error-reporter";
import { sharedMessages } from "@/lib/i18n/client-messages";
import { GeistMono, GeistSans } from "./fonts";
import { Providers } from "./providers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
    title: { default: t("title"), template: "%s · Fillmark" },
    description: t("description"),
    applicationName: "Fillmark",
    // Brand assets live in public/brand.
    icons: {
      icon: [
        { url: "/brand/favicon.svg", type: "image/svg+xml" },
        { url: "/brand/favicon.ico", sizes: "48x48" },
        { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      ],
      apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180" }],
    },
    openGraph: {
      type: "website",
      siteName: "Fillmark",
      images: [{ url: "/brand/og.png", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", images: ["/brand/og.png"] },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfaf7" },
    { media: "(prefers-color-scheme: dark)", color: "#16151c" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, messages] = await Promise.all([getLocale(), getMessages()]);
  return (
    <html
      lang={locale}
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh font-sans">
        {/* Only the shared namespaces; app areas add the rest (components/ui/app-messages). */}
        <NextIntlClientProvider messages={sharedMessages(messages)}>
          <Providers>{children}</Providers>
        </NextIntlClientProvider>
        {/* Browser errors -> /api/client-errors -> Sentry, only when SENTRY_DSN is set. */}
        {process.env.SENTRY_DSN ? <ErrorReporter /> : null}
      </body>
    </html>
  );
}
