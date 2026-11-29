/**
 * Only the hash of a calendar token is stored on the server, so the raw token can be shown
 * once. This remembers it on this device so "Add to my calendar" keeps working next time.
 * Pure convenience: every call is guarded, because storage can be blocked or empty.
 */
const key = (teamId: string) => `fillmark.feed.${teamId}`;

export function readFeedToken(teamId: string): string | null {
  try {
    return window.localStorage.getItem(key(teamId));
  } catch {
    return null;
  }
}

export function rememberFeedToken(teamId: string, token: string): void {
  try {
    window.localStorage.setItem(key(teamId), token);
  } catch {
    // storage unavailable: the person simply makes a new link next time
  }
}

export function forgetFeedToken(teamId: string): void {
  try {
    window.localStorage.removeItem(key(teamId));
  } catch {
    // ignore
  }
}
