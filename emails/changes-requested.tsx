import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { EmailHeading, EmailText, PrimaryButton, Quote, SmallText } from "./components/parts";

export interface ChangesRequestedEmailProps {
  team: string;
  year: number;
  /** The version that was rejected. */
  version: number;
  /** Who asked, by name. */
  name: string;
  /** Human label of the reason, e.g. "Date conflict". */
  reason: string;
  /** Their comment, verbatim. */
  comment: string;
  /** Absolute link to the team page. */
  url: string;
}

export function changesRequestedSubject({ name, team, year }: ChangesRequestedEmailProps) {
  return getTranslator("emails.changesRequested")("subject", { name, team, year });
}

export default function ChangesRequestedEmail(props: ChangesRequestedEmailProps) {
  const t = getTranslator("emails.changesRequested");
  const footer = getTranslator("emails")("footerTeam", { team: props.team, year: props.year });
  return (
    <EmailLayout preview={t("preview", { comment: props.comment })} footer={footer}>
      <EmailHeading>{t("heading", { name: props.name })}</EmailHeading>
      <SmallText>{`${t("reasonLabel")}: ${props.reason}`}</SmallText>
      <Quote>{props.comment}</Quote>
      <EmailText>{t("body", { version: props.version, next: props.version + 1 })}</EmailText>
      <PrimaryButton href={props.url}>{t("cta", { team: props.team })}</PrimaryButton>
    </EmailLayout>
  );
}

ChangesRequestedEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  version: 1,
  name: "Ben",
  reason: "Date conflict",
  comment: "I'm at a conference 14-18 March and I'm on call on the 16th.",
  url: "https://fillmark.ai/t/preview",
} satisfies ChangesRequestedEmailProps;
