/**
 * Privacy-friendly analytics. Script-tag only, switched on by env vars (inlined at build):
 *   Plausible: NEXT_PUBLIC_PLAUSIBLE_DOMAIN (+ optional NEXT_PUBLIC_PLAUSIBLE_SRC for
 *              self-hosted or proxied scripts)
 *   Umami:     NEXT_PUBLIC_UMAMI_WEBSITE_ID (+ NEXT_PUBLIC_UMAMI_SRC, default Umami Cloud)
 * Neither sets cookies. With nothing set, no script loads and track() does nothing.
 */
export type AnalyticsEvent = "cta_click" | "secondary_cta_click" | "waitlist_signup" | "faq_open";

type Props = Record<string, string>;
declare global {
  interface Window {
    plausible?: (event: string, options?: { props?: Props }) => void;
    umami?: { track: (event: string, data?: Props) => void };
  }
}

export function track(event: AnalyticsEvent, props?: Props): void {
  if (typeof window === "undefined") return;
  try {
    window.plausible?.(event, props ? { props } : undefined);
    window.umami?.track(event, props);
  } catch {
    // Analytics must never break the page.
  }
}

export function analyticsConfig() {
  const plausibleDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  if (plausibleDomain) {
    return {
      provider: "plausible" as const,
      src: process.env.NEXT_PUBLIC_PLAUSIBLE_SRC ?? "https://plausible.io/js/script.js",
      attr: { "data-domain": plausibleDomain },
    };
  }
  if (umamiId) {
    return {
      provider: "umami" as const,
      src: process.env.NEXT_PUBLIC_UMAMI_SRC ?? "https://cloud.umami.is/script.js",
      attr: { "data-website-id": umamiId },
    };
  }
  return null;
}
