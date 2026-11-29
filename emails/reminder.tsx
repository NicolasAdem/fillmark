import { getTranslator } from "@/lib/i18n/translator";
import { EmailLayout } from "./components/layout";
import { EmailHeading, EmailText, PrimaryButton, SmallText } from "./components/parts";

export interface ReminderEmailProps {
  /**
   * What the nudge is about: availability homework, or a draft waiting for a verdict. The
   * `…Auto` topics are the daily cron's automatic reminders (v1.3): nobody pressed a button.
   */
  topic: "homework" | "review" | "homeworkAuto" | "reviewAuto";
  /** The person being nudged. */
  name: string;
  /** The person who nudged (unused by the automatic topics). */
  from: string;
  team: string;
  year: number;
  /** Only for the review topics. */
  version?: number;
  url: string;
}

export function reminderSubject(props: ReminderEmailProps) {
  const { topic, from, team, year } = props;
  return getTranslator(`emails.reminder.${topic}`)("subject", { from, team, year });
}

/** Friendly, slightly funny, never guilt-trippy. */
export default function ReminderEmail(props: ReminderEmailProps) {
  const t = getTranslator(`emails.reminder.${props.topic}`);
  const footer = getTranslator("emails")("footerTeam", { team: props.team, year: props.year });
  const values = {
    name: props.name,
    from: props.from,
    team: props.team,
    year: props.year,
    version: props.version ?? 1,
  };
  return (
    <EmailLayout preview={t("preview")} footer={footer}>
      <EmailHeading>{t("heading", values)}</EmailHeading>
      <EmailText>{t("body", values)}</EmailText>
      <PrimaryButton href={props.url}>{t("cta")}</PrimaryButton>
      <SmallText>{t("aside")}</SmallText>
    </EmailLayout>
  );
}

ReminderEmail.PreviewProps = {
  topic: "review",
  name: "Chloe",
  from: "Anna",
  team: "Dream Team",
  year: 2027,
  version: 2,
  url: "https://fillmark.ai/t/preview/review",
} satisfies ReminderEmailProps;
