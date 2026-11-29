import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { sharedMessages } from "@/lib/i18n/client-messages";
import { Analytics } from "./_components/analytics";
import "./marketing.css";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const all = await getMessages();
  // The landing's client islands only translate the hero demo and the waitlist form.
  const messages = {
    ...sharedMessages(all),
    marketing: { demo: all.marketing.demo, pricing: { soon: all.marketing.pricing.soon } },
  };
  return (
    <NextIntlClientProvider messages={messages}>
      {children}
      <Analytics />
    </NextIntlClientProvider>
  );
}
