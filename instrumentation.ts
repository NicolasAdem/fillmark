/**
 * Next.js instrumentation: report server errors (rendering, route handlers, server
 * actions) to Sentry when SENTRY_DSN is set. See lib/monitoring/sentry.ts.
 */
export async function register() {}

export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.SENTRY_DSN) return;
  const { captureException } = await import("@/lib/monitoring/sentry");
  await captureException(error, {
    route: context.routePath,
    url: request.path,
    method: request.method,
    tags: { routeType: context.routeType },
  });
}
