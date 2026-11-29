/**
 * Send transactional email through Resend. Server-only.
 *
 * Without RESEND_API_KEY (local dev, CI) emails are logged instead of sent, so flows can be
 * exercised end to end without an account.
 *
 *   await sendEmail({ to, subject: inviteSubject(props), react: <InviteEmail {...props} /> });
 */
import "server-only";
import type { ReactElement } from "react";
import { Resend } from "resend";
import { serverEnv } from "@/lib/env";
import { renderEmail } from "./render";

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  react: ReactElement;
  replyTo?: string;
  /** Resend idempotency key, e.g. `invite:${memberId}:${tokenHash.slice(0, 8)}`. */
  idempotencyKey?: string;
}

export type SendEmailResult = { ok: true; id: string | null } | { ok: false; error: string };

let client: Resend | null = null;

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const key = serverEnv.resendApiKey();
  if (!key) {
    console.info(
      `[email:dev] to=${JSON.stringify(input.to)} subject=${JSON.stringify(input.subject)}`,
    );
    return { ok: true, id: null };
  }
  client ??= new Resend(key);
  // HTML plus a plain-text alternative from the same template: some clients (and spam
  // filters) want both.
  const { html, text } = await renderEmail(input.react);
  // Resend allows a few requests per second per account: on a 429, wait and retry.
  for (let attempt = 0; ; attempt++) {
    const { data, error } = await client.emails.send(
      {
        from: serverEnv.emailFrom(),
        to: input.to,
        subject: input.subject,
        html,
        text,
        replyTo: input.replyTo ?? REPLY_TO,
      },
      input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined,
    );
    if (!error) return { ok: true, id: data?.id ?? null };
    if (isRateLimit(error) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      continue;
    }
    // Never log the recipient: the error name and message are enough to debug.
    console.error("[email] send failed", { name: error.name, message: error.message });
    return { ok: false, error: error.message };
  }
}

/** Replies reach a person (the founder's inbox), never a no-reply void. */
const REPLY_TO = "hello@fillmark.ai";

function isRateLimit(error: { name?: string; message?: string; statusCode?: number | null }) {
  return error.statusCode === 429 || error.name === "rate_limit_exceeded";
}
