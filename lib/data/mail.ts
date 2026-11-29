/**
 * The team area's outbound mail, in one place.
 *
 * The templates live in `emails/` (React Email, light + dark, plain-text alternatives);
 * these wrappers pick the copy, build the links, send through `sendEmail` (Resend when
 * RESEND_API_KEY is set, a log line otherwise) and, without Supabase, remember what was
 * "sent" for the dev outbox. Callers pass plain data and never touch React.
 */
import "server-only";
import { createElement, type ComponentType } from "react";
import ApprovedEmail, { approvedSubject } from "@/emails/approved";
import ChangesRequestedEmail, { changesRequestedSubject } from "@/emails/changes-requested";
import DraftReadyEmail, { draftReadySubject } from "@/emails/draft-ready";
import InviteEmail, { inviteSubject } from "@/emails/invite";
import LoginCodeEmail, { loginCodeSubject } from "@/emails/login-code";
import ReminderEmail, { reminderSubject } from "@/emails/reminder";
import { renderTemplate } from "@/lib/email/render";
import { sendEmail } from "@/lib/email/send";
import { isSupabaseConfigured, serverEnv } from "@/lib/env";
import { getTranslator } from "@/lib/i18n/translator";
import type { ReasonCategory } from "@/lib/types";

export type OutboxKind =
  "invite" | "nudge" | "login" | "review-nudge" | "draft-ready" | "changes-requested" | "approved";

export interface OutboxEntry {
  to: string;
  kind: OutboxKind;
  subject: string;
  url: string;
  /** Plain-text body, so tests and people can read what was sent. */
  text: string;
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

const teamUrl = (teamId: string, path = "") => `${serverEnv.appUrl()}/t/${teamId}${path}`;

/** Render one template, log it for the dev outbox, send it. Never throws. */
async function deliver<P extends object>(input: {
  to: string;
  kind: OutboxKind;
  subject: string;
  url: string;
  Component: ComponentType<P>;
  props: P;
  idempotencyKey?: string;
}): Promise<boolean> {
  try {
    const { text } = await renderTemplate(input.Component, input.props);
    remember({ to: input.to, kind: input.kind, subject: input.subject, url: input.url, text });
    const res = await sendEmail({
      to: input.to,
      subject: input.subject,
      react: createElement(input.Component, input.props),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    });
    if (!res.ok) console.warn(`[mail] ${input.kind} failed`, res.error);
    return res.ok;
  } catch (err) {
    console.warn(`[mail] ${input.kind} failed`, err);
    return false;
  }
}

/** One message per person (nobody sees anybody else's address). True when all went out. */
async function eachRecipient(
  recipients: readonly string[],
  send: (to: string) => Promise<boolean>,
): Promise<boolean> {
  let ok = true;
  for (const to of new Set(recipients.map((r) => r.toLowerCase()))) {
    ok = (await send(to)) && ok;
  }
  return ok;
}

/* --------------------------------- invite --------------------------------- */

export async function sendInviteMail(input: {
  to: string;
  inviterName: string;
  teamName: string;
  year: number;
  token: string;
}): Promise<boolean> {
  const props = {
    team: input.teamName,
    year: input.year,
    inviter: input.inviterName,
    url: joinUrl(input.token),
  };
  return deliver({
    to: input.to,
    kind: "invite",
    subject: inviteSubject(props),
    url: props.url,
    Component: InviteEmail,
    props,
  });
}

/* ------------------------------ login + nudges ----------------------------- */

export async function sendLoginCodeMail(input: {
  to: string;
  code: string;
  link: string;
}): Promise<boolean> {
  const props = { code: input.code, url: input.link };
  return deliver({
    to: input.to,
    kind: "login",
    subject: loginCodeSubject(props),
    url: input.link,
    Component: LoginCodeEmail,
    props,
  });
}

/** "Your days, please": the homework nudge. */
export async function sendNudgeMail(input: {
  to: string;
  name: string;
  fromName: string;
  teamName: string;
  year: number;
  /** An invite link when they haven't joined yet, else their availability page. */
  url: string;
}): Promise<boolean> {
  const props = {
    topic: "homework" as const,
    name: input.name,
    from: input.fromName,
    team: input.teamName,
    year: input.year,
    url: input.url,
  };
  return deliver({
    to: input.to,
    kind: "nudge",
    subject: reminderSubject(props),
    url: input.url,
    Component: ReminderEmail,
    props,
  });
}

/** "Your verdict, please": the nudge for someone who hasn't reviewed the draft yet. */
export async function sendReviewNudge(input: {
  to: string;
  name: string;
  fromName: string;
  teamId: string;
  teamName: string;
  year: number;
  version: number;
}): Promise<boolean> {
  const url = teamUrl(input.teamId, "/review");
  const props = {
    topic: "review" as const,
    name: input.name,
    from: input.fromName,
    team: input.teamName,
    year: input.year,
    version: input.version,
    url,
  };
  return deliver({
    to: input.to,
    kind: "review-nudge",
    subject: reminderSubject(props),
    url,
    Component: ReminderEmail,
    props,
  });
}

/* --------------------------------- review --------------------------------- */

interface TeamInfo {
  teamId: string;
  teamName: string;
  year: number;
}

/** A draft is ready: tell everyone on the team. */
export async function sendDraftReady(
  input: TeamInfo & { to: readonly string[]; version: number; scheduleId: string },
): Promise<boolean> {
  const props = {
    team: input.teamName,
    year: input.year,
    version: input.version,
    url: teamUrl(input.teamId, "/review"),
  };
  return eachRecipient(input.to, (to) =>
    deliver({
      to,
      kind: "draft-ready",
      subject: draftReadySubject(props),
      url: props.url,
      Component: DraftReadyEmail,
      props,
      idempotencyKey: `draft-ready:${input.scheduleId}:${to}`,
    }),
  );
}

/** Someone asked for changes: the whole team gets the comment word for word. */
export async function sendChangesRequested(
  input: TeamInfo & {
    to: readonly string[];
    version: number;
    scheduleId: string;
    byName: string;
    reason: ReasonCategory;
    comment: string;
  },
): Promise<boolean> {
  const props = {
    team: input.teamName,
    year: input.year,
    version: input.version,
    name: input.byName,
    reason: getTranslator("review")(`reasons.${input.reason}`),
    comment: input.comment,
    url: teamUrl(input.teamId),
  };
  return eachRecipient(input.to, (to) =>
    deliver({
      to,
      kind: "changes-requested",
      subject: changesRequestedSubject(props),
      url: props.url,
      Component: ChangesRequestedEmail,
      props,
      idempotencyKey: `changes:${input.scheduleId}:${to}`,
    }),
  );
}

/** Everyone approved: the schedule is final. */
export async function sendApproved(
  input: TeamInfo & { to: readonly string[]; version: number; scheduleId: string },
): Promise<boolean> {
  const props = {
    team: input.teamName,
    year: input.year,
    version: input.version,
    url: teamUrl(input.teamId, "/schedule"),
    calendarUrl: teamUrl(input.teamId, "/review#calendar"),
  };
  return eachRecipient(input.to, (to) =>
    deliver({
      to,
      kind: "approved",
      subject: approvedSubject(props),
      url: props.url,
      Component: ApprovedEmail,
      props,
      idempotencyKey: `approved:${input.scheduleId}:${to}`,
    }),
  );
}
