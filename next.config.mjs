// Plain ESM (not .ts) on purpose: Hostinger's Node.js builder reportedly manages the Next
// config file itself; a .mjs file is the format it recognises. After each deploy, check the
// build log shows this config is used (see docs/DEPLOY.md, "Verify").
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

/** @type {import("next").NextConfig} */
const nextConfig = {
  // Plain Node on Hostinger: no Edge runtime, no Vercel image optimisation (sharp is native).
  images: { unoptimized: true },
  // HiGHS ships a .wasm next to its loader; keep it in node_modules. lib/solver/highs.ts
  // also reads the .wasm from disk, so the solver works even if this is ignored.
  serverExternalPackages: ["highs"],
  poweredByHeader: false,
  reactStrictMode: true,
  // Inline the (small, ~15 KB gzipped) stylesheet into the HTML: no render-blocking CSS
  // round trip before the landing page's first paint (mobile Lighthouse, LCP).
  experimental: { inlineCss: true },
};

export default withNextIntl(nextConfig);
