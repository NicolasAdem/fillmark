/**
 * Translator for code outside React (solver messages, emails, .ics, Excel export).
 * Same messages and formats as the UI.
 */
import { createTranslator, type Messages, type NamespaceKeys, type NestedKeyOf } from "next-intl";
import messages from "@/messages/en.json";
import { defaultLocale, formats, timeZone } from "./config";

export function getTranslator<N extends NamespaceKeys<Messages, NestedKeyOf<Messages>>>(
  namespace?: N,
) {
  return createTranslator({ locale: defaultLocale, messages, formats, timeZone, namespace });
}
