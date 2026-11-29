import { getTranslator } from "@/lib/i18n/translator";
import { listRows } from "./rows";
import type { ExportInput } from "./types";

function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * The List sheet as CSV: RFC 4180 quoting, CRLF, and a UTF-8 BOM so Excel opens accents
 * correctly.
 */
export function buildCsv(input: ExportInput): string {
  const t = getTranslator("export.excel");
  const head = [t("colDate"), t("colWeekday"), t("colHoliday"), t("colPeople")];
  const rows = listRows(input).map((r) => [
    r.date,
    r.weekday,
    r.holiday,
    r.people.map((p) => p.name).join(", "),
  ]);
  return "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
