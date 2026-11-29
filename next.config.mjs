// Plain ESM (not .ts) on purpose: Hostinger's Node.js builder reportedly manages the Next
// config file itself; a .mjs file is the format it recognises. After each deploy, check the
// build log shows this config is used (see docs/DEPLOY.md, "Verify").
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

const dev = process.env.NODE_ENV !== "production";

/** Origin of a URL, or null. */
function origin(url) {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}

/**
 * Content Security Policy (v1.3). Computed at build time from the NEXT_PUBLIC_* values
 * (inlined anyway). Scripts: our own plus the optional cookie-free analytics script.
 * 'unsafe-inline' is needed by Next's inline bootstrap without per-request nonces, which
 * would make every page dynamic (the landing page is static for speed); everything else is
 * locked down: no framing, no plugins, no foreign forms, no foreign base URLs.
 */
function contentSecurityPolicy() {
  const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const scripts = ["'self'", "'unsafe-inline'"];
  const connect = ["'self'"];
  if (supabase) connect.push(supabase, supabase.replace(/^https:/, "wss:"));
  if (process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN) {
    const src = origin(process.env.NEXT_PUBLIC_PLAUSIBLE_SRC) ?? "https://plausible.io";
    scripts.push(src);
    connect.push(src);
  } else if (process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID) {
    const src = origin(process.env.NEXT_PUBLIC_UMAMI_SRC) ?? "https://cloud.umami.is";
    scripts.push(src);
    connect.push(src, "https://api-gateway.umami.dev");
  }
  if (dev) scripts.push("'unsafe-eval'"); // React dev tooling only
  return [
    "default-src 'self'",
    `script-src ${scripts.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy() },
  // Browsers ignore HSTS over plain http (localhost), so this is safe everywhere.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  // Plain Node on Hostinger: no Edge runtime, no Vercel image optimisation (sharp is native).
  images: { unoptimized: true },
  // HiGHS ships a .wasm next to its loader; keep it in node_modules. lib/solver/highs.ts
  // also reads the .wasm from disk, so the solver works even if this is ignored.
  serverExternalPackages: ["highs"],
  // The solver worker thread is a plain file built by scripts/build-worker.mjs (webpack can't
  // address worker chunks at run time); make sure the traced server output ships it.
  outputFileTracingIncludes: { "/*": ["./worker-dist/solver-worker.mjs"] },
  poweredByHeader: false,
  reactStrictMode: true,
  // Inline the (small, ~15 KB gzipped) stylesheet into the HTML: no render-blocking CSS
  // round trip before the landing page's first paint (mobile Lighthouse, LCP).
  // cpus/workerThreads: 1 process, no worker threads, for restricted shared build hosts.
  experimental: { inlineCss: true, cpus: 1, workerThreads: false },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Pages whose URL carries a secret (invite, sign-in link): never send it anywhere.
      {
        source: "/join/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/auth/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
