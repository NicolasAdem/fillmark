import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { CodeBox, EmailHeading, EmailText, PrimaryButton, SmallText } from "./components/parts";

export interface InviteEmailProps {
  team: string;
  year: number;
  inviter: string;
  /** Absolute magic link: `${APP_URL}/join/${token}` */
  url: string;
  /** Optional 6-digit sign-in code, shown under the button when we have a fresh one. */
  code?: string;
}

export function inviteSubject({ team, year, inviter }: InviteEmailProps) {
  return getTranslator("emails.invite")("subject", { team, year, inviter });
}

/** "Anna added you to Dream Team's 2027 schedule. It takes about 5 minutes." */
export default function InviteEmail(props: InviteEmailProps) {
  const t = getTranslator("emails");
  const values = { team: props.team, year: props.year, inviter: props.inviter };
  return (
    <EmailLayout preview={t("invite.preview")} footer={t("footerWhy", { team: props.team })}>
      <EmailHeading>{t("invite.heading", values)}</EmailHeading>
      <EmailText>{t("invite.body")}</EmailText>
      <PrimaryButton href={props.url}>{t("invite.cta")}</PrimaryButton>
      {props.code ? (
        <>
          <SmallText>{t("invite.codeLabel")}</SmallText>
          <CodeBox code={props.code} />
          <SmallText>{t("invite.codeNote")}</SmallText>
        </>
      ) : null}
      <SmallText>{t("linkNote")}</SmallText>
    </EmailLayout>
  );
}

InviteEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  inviter: "Anna",
  url: "https://fillmark.ai/join/preview-token",
  code: "482913",
} satisfies InviteEmailProps;
