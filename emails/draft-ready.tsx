import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { EmailHeading, EmailText, PrimaryButton } from "./components/parts";

export interface DraftReadyEmailProps {
  team: string;
  year: number;
  version: number;
  /** Absolute link to /t/{id}/review. */
  url: string;
}

export function draftReadySubject({ team, year }: DraftReadyEmailProps) {
  return getTranslator("emails.draftReady")("subject", { team, year });
}

export default function DraftReadyEmail(props: DraftReadyEmailProps) {
  const t = getTranslator("emails.draftReady");
  const values = { team: props.team, year: props.year, version: props.version };
  const footer = getTranslator("emails")("footerTeam", values);
  return (
    <EmailLayout preview={t("preview", values)} footer={footer}>
      <EmailHeading>{t("heading", values)}</EmailHeading>
      <EmailText>{t("body")}</EmailText>
      <PrimaryButton href={props.url}>{t("cta")}</PrimaryButton>
    </EmailLayout>
  );
}

DraftReadyEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  version: 1,
  url: "https://fillmark.ai/t/preview/review",
} satisfies DraftReadyEmailProps;
