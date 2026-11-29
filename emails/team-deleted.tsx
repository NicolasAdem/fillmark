import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { EmailHeading, EmailText, PrimaryButton, SmallText } from "./components/parts";

export interface TeamDeletedEmailProps {
  team: string;
  year: number;
  /** Who deleted it. */
  name: string;
  /** Last day it can be restored, already formatted ("6 December"). */
  until: string;
  /** The team page, which offers "Undo" until then. */
  url: string;
}

export function teamDeletedSubject({ team, year, name }: TeamDeletedEmailProps) {
  return getTranslator("emails.teamDeleted")("subject", { team, year, name });
}

/** "Anna deleted Dream Team. Undo until 6 December." Calm, with the way back up front. */
export default function TeamDeletedEmail(props: TeamDeletedEmailProps) {
  const t = getTranslator("emails.teamDeleted");
  const footer = getTranslator("emails")("footerTeam", { team: props.team, year: props.year });
  const values = { team: props.team, year: props.year, name: props.name, until: props.until };
  return (
    <EmailLayout preview={t("preview", values)} footer={footer}>
      <EmailHeading>{t("heading", values)}</EmailHeading>
      <EmailText>{t("body", values)}</EmailText>
      <PrimaryButton href={props.url}>{t("cta")}</PrimaryButton>
      <SmallText>{t("aside", values)}</SmallText>
    </EmailLayout>
  );
}

TeamDeletedEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  name: "Anna",
  until: "6 December",
  url: "https://fillmark.ai/t/preview",
} satisfies TeamDeletedEmailProps;
