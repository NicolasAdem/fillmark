import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { CodeBox, EmailHeading, EmailText, PrimaryButton } from "./components/parts";

export interface LoginCodeEmailProps {
  code: string;
  /** Absolute magic link (/auth/confirm?...). */
  url: string;
}

export function loginCodeSubject({ code }: LoginCodeEmailProps) {
  return getTranslator("emails.signIn")("subject", { code });
}

export default function LoginCodeEmail({ code, url }: LoginCodeEmailProps) {
  const t = getTranslator("emails.signIn");
  return (
    <EmailLayout preview={t("preview", { code })} footer={t("footer")}>
      <EmailHeading>{t("heading")}</EmailHeading>
      <CodeBox code={code} />
      <EmailText>{t("body")}</EmailText>
      <PrimaryButton href={url}>{t("cta")}</PrimaryButton>
    </EmailLayout>
  );
}

LoginCodeEmail.PreviewProps = {
  code: "482913",
  url: "https://fillmark.ai/auth/confirm?token_hash=preview&type=magiclink",
} satisfies LoginCodeEmailProps;
