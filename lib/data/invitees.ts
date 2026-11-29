/**
 * Parse "who do you want to invite" text: one box, pasted lists welcome.
 *   Ben <ben@x.org>, "Chloe Park" chloe@x.org; dana.k@x.org
 *   Ben, ben@x.org            (name, then address)
 */
export interface Invitee {
  name: string;
  email: string;
}

const EMAIL = /[^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+/;

/** "ben.smith@x.org" -> "Ben Smith" */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local.split(/[._\-+]+/).filter((w) => /[a-z]/i.test(w));
  const name = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  return name || email;
}

export function isEmail(value: string): boolean {
  const m = value.trim().match(EMAIL);
  return !!m && m[0] === value.trim();
}

export function parseInvitees(text: string): { invitees: Invitee[]; rejected: string[] } {
  const invitees: Invitee[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  let pendingName: string | null = null;

  const entries = text
    .split(/[\n\r;,]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  const flushPending = () => {
    if (pendingName) rejected.push(pendingName);
    pendingName = null;
  };

  for (const entry of entries) {
    const match = entry.match(EMAIL);
    if (!match) {
      flushPending();
      pendingName = entry.replace(/[<>"']/g, "").trim() || null;
      continue;
    }
    const email = match[0].toLowerCase();
    const inline = entry
      .replace(match[0], "")
      .replace(/[<>"'()]/g, "")
      .trim();
    const name = inline || pendingName || nameFromEmail(email);
    pendingName = null;
    if (seen.has(email)) continue;
    seen.add(email);
    invitees.push({ name: name.slice(0, 60), email });
  }
  flushPending();
  return { invitees, rejected };
}
