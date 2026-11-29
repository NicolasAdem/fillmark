/**
 * Which messages reach the browser. The root layout sends only the small shared namespaces,
 * so the landing page doesn't carry the whole app's copy in its HTML. App areas with client
 * components (team pages, the wizard, join, sign-in) render `<AppMessages>`, which sends
 * everything.
 */
import type { Messages } from "next-intl";

/** Namespaces any page's client components may use (error boundary, theme toggle, …). */
export const SHARED_NAMESPACES = ["meta", "common", "brand", "theme", "states", "errors"] as const;

export function sharedMessages(all: Messages) {
  return Object.fromEntries(SHARED_NAMESPACES.map((ns) => [ns, all[ns]])) as Pick<
    Messages,
    (typeof SHARED_NAMESPACES)[number]
  >;
}
