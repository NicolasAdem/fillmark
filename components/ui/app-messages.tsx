import { NextIntlClientProvider } from "next-intl";

/**
 * Every message, for areas whose client components translate (team pages, the create-team
 * wizard, join, sign-in). Rendered from a server component, next-intl fills it from the
 * request config. The root layout only sends `SHARED_NAMESPACES` (lib/i18n/client-messages).
 */
export function AppMessages({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider>{children}</NextIntlClientProvider>;
}
