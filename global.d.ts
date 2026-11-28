import type { formats } from "@/lib/i18n/config";
import type messages from "./messages/en.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: "en";
    Messages: typeof messages;
    Formats: typeof formats;
  }
}
