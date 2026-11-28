import { getRequestConfig } from "next-intl/server";
import { defaultLocale, formats, timeZone } from "./config";

/**
 * next-intl request config (wired in next.config.ts). English only, no locale routing:
 * URLs stay clean (/t/…, not /en/t/…). Adding a locale later = add messages/<locale>.json,
 * extend `locales`, and pick the locale here (cookie or Accept-Language).
 */
export default getRequestConfig(async () => {
  const locale = defaultLocale;
  return {
    locale,
    timeZone,
    formats,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
