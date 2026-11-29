import { analyticsConfig } from "../_lib/analytics";

/** One deferred script tag, or nothing. Server component: adds no client JS of its own. */
export function Analytics() {
  const config = analyticsConfig();
  if (!config) return null;
  return <script defer src={config.src} {...config.attr} />;
}
