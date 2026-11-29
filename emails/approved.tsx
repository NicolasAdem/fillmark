import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { EmailHeading, EmailText, PrimaryButton, SmallText, TextLink } from "./components/parts";

export interface ApprovedEmailProps {
  team: string;
  year: number;
  version: number;
  /** Absolute link to the schedule. */
  url: string;
  /** Absolute link to where the calendar subscription lives. */
  calendarUrl: string;
}

export function approvedSubject({ team, year }: ApprovedEmailProps) {
  return getTranslator("emails.approved")("subject", { team, year });
}

export default function ApprovedEmail(props: ApprovedEmailProps) {
  const t = getTranslator("emails.approved");
  const values = { team: props.team, year: props.year, version: props.version };
  const footer = getTranslator("emails")("footerTeam", values);
  return (
    <EmailLayout preview={t("preview", values)} footer={footer}>
      <EmailHeading>{t("heading", values)}</EmailHeading>
      <EmailText>{t("body", values)}</EmailText>
      <PrimaryButton href={props.url}>{t("cta")}</PrimaryButton>
      <SmallText>
        <TextLink href={props.calendarUrl}>{t("calendar")}</TextLink>
      </SmallText>
    </EmailLayout>
  );
}

ApprovedEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  version: 2,
  url: "https://fillmark.ai/t/preview/schedule",
  calendarUrl: "https://fillmark.ai/t/preview/review#calendar",
} satisfies ApprovedEmailProps;
