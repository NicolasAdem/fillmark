/**
 * Every email template with its sample props and subject. Drives the dev preview route
 * (/dev/emails) and the render snapshot tests, so a new template is one line here.
 */
import type { ComponentType } from "react";
import ApprovedEmail, { approvedSubject } from "@/emails/approved";
import ChangesRequestedEmail, { changesRequestedSubject } from "@/emails/changes-requested";
import DraftReadyEmail, { draftReadySubject } from "@/emails/draft-ready";
import InviteEmail, { inviteSubject } from "@/emails/invite";
import LoginCodeEmail, { loginCodeSubject } from "@/emails/login-code";
import ReminderEmail, { reminderSubject } from "@/emails/reminder";
import TeamDeletedEmail, { teamDeletedSubject } from "@/emails/team-deleted";

export interface EmailEntry {
  name: string;
  Component: ComponentType<never>;
  props: unknown;
  subject: string;
}

function entry<P extends object>(
  name: string,
  Component: ComponentType<P> & { PreviewProps: P },
  subject: (props: P) => string,
  props: P = Component.PreviewProps,
): EmailEntry {
  return {
    name,
    Component: Component as unknown as ComponentType<never>,
    props,
    subject: subject(props),
  };
}

export const EMAIL_TEMPLATES: EmailEntry[] = [
  entry("invite", InviteEmail, inviteSubject),
  entry("login-code", LoginCodeEmail, loginCodeSubject),
  entry("reminder-homework", ReminderEmail, reminderSubject, {
    ...ReminderEmail.PreviewProps,
    topic: "homework",
    version: undefined,
    url: "https://fillmark.ai/t/preview/availability",
  }),
  entry("reminder-review", ReminderEmail, reminderSubject),
  entry("reminder-homework-auto", ReminderEmail, reminderSubject, {
    ...ReminderEmail.PreviewProps,
    topic: "homeworkAuto",
    version: undefined,
    url: "https://fillmark.ai/t/preview/availability",
  }),
  entry("reminder-review-auto", ReminderEmail, reminderSubject, {
    ...ReminderEmail.PreviewProps,
    topic: "reviewAuto",
  }),
  entry("team-deleted", TeamDeletedEmail, teamDeletedSubject),
  entry("draft-ready", DraftReadyEmail, draftReadySubject),
  entry("changes-requested", ChangesRequestedEmail, changesRequestedSubject),
  entry("approved", ApprovedEmail, approvedSubject),
];
