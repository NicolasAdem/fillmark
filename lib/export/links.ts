/**
 * Subscription link builders. Pure and client-safe (no tokens are created here).
 */

export type FeedView = "mine" | "team";

/** https://host/api/feed/<token>.ics (optionally ?view=team) */
export function feedUrl(origin: string, token: string, view: FeedView = "mine"): string {
  const base = `${origin.replace(/\/+$/, "")}/api/feed/${token}.ics`;
  return view === "team" ? `${base}?view=team` : base;
}

/** Apple Calendar (and most other apps) open `webcal://` as "subscribe". */
export function webcalUrl(httpUrl: string): string {
  return httpUrl.replace(/^https?:\/\//i, "webcal://");
}

/** Google Calendar's "add by URL" deep link. Needs a publicly reachable URL. */
export function googleSubscribeUrl(httpUrl: string): string {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(httpUrl))}`;
}

/** Outlook on the web "Add from web". `work` targets Microsoft 365 work or school accounts. */
export function outlookSubscribeUrl(httpUrl: string, name: string, work = false): string {
  const host = work ? "outlook.office.com" : "outlook.live.com";
  return `https://${host}/calendar/0/addfromweb?url=${encodeURIComponent(httpUrl)}&name=${encodeURIComponent(name)}`;
}
