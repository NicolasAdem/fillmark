import { Button, Heading, Text } from "@react-email/components";
import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout, emailStyles } from "./components/layout";

export interface InviteEmailProps {
  team: string;
  year: number;
  inviter: string;
  /** Absolute URL: `${APP_URL}/join/${token}` */
  url: string;
}

export function inviteSubject(props: InviteEmailProps) {
  const { team, year, inviter } = props;
  return getTranslator("emails.invite")("subject", { team, year, inviter });
}

/** Sent by the team agent when someone is invited. Owner of the design: review agent. */
export default function InviteEmail(props: InviteEmailProps) {
  const t = getTranslator("emails");
  return (
    <EmailLayout preview={t("invite.preview")} footer={t("footerWhy", { team: props.team })}>
      <Heading as="h1" style={emailStyles.heading}>
        {t("invite.heading", { team: props.team, year: props.year })}
      </Heading>
      <Text style={emailStyles.body}>{t("invite.body", { inviter: props.inviter })}</Text>
      <Button href={props.url} style={emailStyles.button}>
        {t("invite.cta")}
      </Button>
    </EmailLayout>
  );
}

InviteEmail.PreviewProps = {
  team: "Dream Team",
  year: 2027,
  inviter: "Anna",
  url: "https://fillmark.ai/join/preview-token",
} satisfies InviteEmailProps;
