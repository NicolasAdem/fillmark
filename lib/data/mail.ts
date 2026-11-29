/**
 * The team area's outbound mail, in one place.
 *
 * Agent 5 (review/emails) owns the real templates in `emails/` and `lib/email`. Until
 * `sendInvite` / `sendLoginCode` exist there, these wrappers send plain, on-brand text via
 * the shared `sendEmail`. HOOK: when the templates land, swap the bodies below for calls to
 * them; callers don't change.
 */
import "server-only";
import { createElement, type ReactElement } from "react";
import { sendEmail } from "@/lib/email/send";
import { isSupabaseConfigured, serverEnv } from "@/lib/env";
import { getTranslator } from "@/lib/i18n/translator";

const wrap = (...children: Array<ReactElement | string>) =>
  createElement(
    "div",
    { style: { fontFamily: "system-ui, sans-serif", maxWidth: 480, lineHeight: 1.5 } },
    ...children,
  );
const p = (text: string) => createElement("p", { key: text }, text);
const button = (href: string, label: string) =>
  createElement(
    "a",
    {
      key: href,
      href,
      style: {
        display: "inline-block",
        padding: "10px 18px",
        borderRadius: 10,
        background: "#4a2fb8",
        color: "#fff",
        textDecoration: "none",
        fontWeight: 600,
      },
    },
    label,
  );

export interface OutboxEntry {
  to: string;
  kind: "invite" | "nudge" | "login";
  subject: string;
  url: string;
  at: string;
}

const g = globalThis as unknown as { __fillmarkOutbox?: OutboxEntry[] };

/**
 * Local mode only (no Supabase): remember what we "sent", so people trying Fillmark without
 * a mail provider, and the e2e tests, can open invite links. Read by /auth/dev-outbox.
 */
export function outbox(): OutboxEntry[] {
  return (g.__fillmarkOutbox ??= []);
}

function remember(entry: Omit<OutboxEntry, "at">) {
  if (isSupabaseConfigured()) return;
  const box = outbox();
  box.push({ ...entry, at: new Date().toISOString() });
  if (box.length > 200) box.splice(0, box.length - 200);
}

export function joinUrl(token: string): string {
  return `${serverEnv.appUrl()}/join/${token}`;
}

export async function sendInviteMail(input: {
  to: string;
  inviterName: string;
  teamName: string;
  year: number;
  token: string;
}): Promise<boolean> {
  const t = getTranslator("emails");
  const values = { inviter: input.inviterName, team: input.teamName, year: input.year };
  const url = joinUrl(input.token);
  remember({ to: input.to, kind: "invite", subject: t("invite.subject", values), url });
  const res = await sendEmail({
    to: input.to,
    subject: t("invite.subject", values),
    react: wrap(
      createElement("h1", { key: "h" }, t("invite.heading", values)),
      p(t("invite.body", values)),
      button(url, t("invite.cta")),
      p(t("footerWhy", { team: input.teamName })),
    ),
  });
  if (!res.ok) console.warn("[mail] invite failed", res.error);
  return res.ok;
}

export async function sendNudgeMail(input: {
  to: string;
  name: string;
  fromName: string;
  teamName: string;
  year: number;
  /** An invite link when they haven't joined yet, else their availability page. */
  url: string;
}): Promise<boolean> {
  const t = getTranslator("team.mail.nudge");
  const values = { from: input.fromName, team: input.teamName, year: input.year, name: input.name };
  remember({ to: input.to, kind: "nudge", subject: t("subject", values), url: input.url });
  const res = await sendEmail({
    to: input.to,
    subject: t("subject", values),
    react: wrap(
      createElement("h1", { key: "h" }, t("heading", values)),
      p(t("body", values)),
      button(input.url, t("cta")),
    ),
  });
  if (!res.ok) console.warn("[mail] nudge failed", res.error);
  return res.ok;
}

export async function sendLoginCodeMail(input: {
  to: string;
  code: string;
  link: string;
}): Promise<boolean> {
  const t = getTranslator("emails.signIn");
  const res = await sendEmail({
    to: input.to,
    subject: t("subject", { code: input.code }),
    react: wrap(
      createElement("h1", { key: "h" }, t("heading")),
      createElement(
        "p",
        { key: "c", style: { fontSize: 32, letterSpacing: 6, fontWeight: 700 } },
        input.code,
      ),
      p(t("body")),
      button(input.link, t("cta")),
    ),
  });
  if (!res.ok) console.warn("[mail] login code failed", res.error);
  return res.ok;
}
