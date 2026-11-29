/**
 * Print view: the whole year on one landscape page (A4 or Letter), for the hospital wall.
 * Returns a standalone HTML document; the print stylesheet does the layout work.
 *
 * Colour is never the only cue: every shift shows the person's initials, and holidays carry
 * a bold outline and a star, so a black-and-white printer still reads.
 */
import { PERSON_PALETTE, teamInitials } from "@/lib/brand";
import { dateRange, isoWeekday } from "@/lib/dates";
import { timeZone } from "@/lib/i18n/config";
import { formattingLocale, weekdayLabels } from "@/lib/i18n/format";
import { getTranslator } from "@/lib/i18n/translator";
import type { ExportInput } from "./types";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function buildPrintHtml(input: ExportInput, opts: { sample?: boolean } = {}): string {
  const t = getTranslator("export.print");
  const byId = new Map(input.members.map((m) => [m.id, m]));
  const inits = teamInitials(input.members.map((m) => m.name));
  const initialsOf = new Map(input.members.map((m, i) => [m.id, inits[i] ?? "?"]));
  const monthFmt = new Intl.DateTimeFormat(formattingLocale(input.country), {
    month: "long",
    timeZone,
  });
  const labels = weekdayLabels(input.weekStart, "narrow", input.country);

  const months = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const mm = String(month).padStart(2, "0");
    const first = `${input.year}-${mm}-01`;
    const lastDay = new Date(Date.UTC(input.year, month, 0)).getUTCDate();
    const offset = (isoWeekday(first) - input.weekStart + 7) % 7;
    const cells: string[] = Array.from({ length: offset }, () => `<td class="pad"></td>`);
    for (const date of dateRange(
      first,
      `${input.year}-${mm}-${String(lastDay).padStart(2, "0")}`,
    )) {
      const ids = input.assignments[date] ?? [];
      const people = ids.map((id) => byId.get(id)).filter((p) => !!p);
      const lead = people[0];
      const style = lead
        ? ` style="background:${PERSON_PALETTE[lead.color].fill};color:${PERSON_PALETTE[lead.color].ink}"`
        : "";
      const tag = people.map((p) => initialsOf.get(p.id) ?? "").join("/");
      const holiday = input.holidays[date];
      const cls = ["day", holiday ? "holiday" : "", isoWeekday(date) >= 6 ? "weekend" : ""]
        .filter(Boolean)
        .join(" ");
      cells.push(
        `<td class="${cls}"${style}${holiday ? ` title="${esc(holiday)}"` : ""}>` +
          `<span class="n">${Number(date.slice(8))}${holiday ? "★" : ""}</span>` +
          `<span class="who">${esc(tag)}</span></td>`,
      );
    }
    while (cells.length % 7 !== 0) cells.push(`<td class="pad"></td>`);
    const rows: string[] = [];
    for (let r = 0; r < cells.length; r += 7)
      rows.push(`<tr>${cells.slice(r, r + 7).join("")}</tr>`);
    return (
      `<section class="month"><h2>${esc(monthFmt.format(new Date(Date.UTC(input.year, i, 1))))}</h2>` +
      `<table><thead><tr>${labels.map((l) => `<th>${esc(l.label)}</th>`).join("")}</tr></thead>` +
      `<tbody>${rows.join("")}</tbody></table></section>`
    );
  });

  const legend = input.members
    .map(
      (m) =>
        `<li><span class="chip" style="background:${PERSON_PALETTE[m.color].fill};color:${PERSON_PALETTE[m.color].ink}">${esc(initialsOf.get(m.id) ?? "")}</span>${esc(m.name)}</li>`,
    )
    .join("");

  const holidayList = Object.entries(input.holidays)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, name]) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))} ${esc(name)}`)
    .join(" · ");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(t("documentTitle", { team: input.teamName, year: input.year }))}</title>
<style>
  @page { size: landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 12px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2230; background: #fbfaf7; }
  .page { max-width: 1200px; margin: 0 auto; padding: 16px; }
  header { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap; margin-bottom: 10px; }
  h1 { font-size: 20px; margin: 0; letter-spacing: -0.01em; }
  .meta { color: #6b7080; font-size: 11px; }
  .toolbar { margin-left: auto; display: flex; gap: 8px; align-items: center; }
  button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 0; background: #332288; color: #fff; cursor: pointer; }
  ul.legend { display: flex; gap: 14px; list-style: none; margin: 0 0 10px; padding: 0; flex-wrap: wrap; }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .chip { display: inline-grid; place-items: center; min-width: 26px; height: 18px; padding: 0 5px; border-radius: 9px; font-weight: 700; font-size: 10px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px 10px; }
  .month h2 { margin: 0 0 3px; font-size: 12px; text-transform: capitalize; }
  table { width: 100%; border-collapse: separate; border-spacing: 1px; table-layout: fixed; }
  th { font-size: 9px; font-weight: 600; color: #6b7080; text-align: center; padding: 0; }
  td { height: 25px; padding: 1px 2px; vertical-align: top; border-radius: 3px; background: #fff; border: 1px solid #d9d6ce; overflow: hidden; }
  td.pad { background: transparent; border-color: transparent; }
  td.weekend:not([style]) { background: #f1efe9; }
  td.holiday { outline: 2px solid #1f2230; outline-offset: -2px; }
  .n { display: block; font-size: 9px; line-height: 1; font-weight: 700; }
  .who { display: block; font-size: 8.5px; line-height: 1.1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: clip; }
  footer { margin-top: 8px; color: #6b7080; font-size: 10px; display: flex; justify-content: space-between; gap: 12px; }
  .sample { background: #fff3cd; border: 1px solid #e5c76b; border-radius: 8px; padding: 6px 10px; margin-bottom: 10px; font-size: 11px; }
  @media print {
    body { background: #fff; }
    .page { max-width: none; padding: 0; }
    .toolbar { display: none; }
    .grid { gap: 5px 8px; }
    td { height: 6.4mm; }
    .page { break-inside: avoid; page-break-inside: avoid; }
    header { margin-bottom: 4px; }
    ul.legend { margin-bottom: 4px; }
    footer { margin-top: 4px; }
    h1 { font-size: 16px; }
  }
  @media (max-width: 800px) { .grid { grid-template-columns: repeat(2, 1fr); } }
  @media print and (min-width: 1px) { .grid { grid-template-columns: repeat(4, 1fr); } }
</style>
</head>
<body>
<div class="page">
  <header>
    <h1>${esc(input.teamName)} · ${input.year}</h1>
    <span class="meta">${esc(t("version", { version: input.version }))}</span>
    <div class="toolbar"><button type="button" onclick="window.print()">${esc(t("printButton"))}</button></div>
  </header>
  ${opts.sample ? `<div class="sample">${esc(t("sample"))}</div>` : ""}
  <ul class="legend">${legend}</ul>
  <div class="grid">${months.join("")}</div>
  <footer>
    <span>${esc(t("legendNote"))}${holidayList ? ` ${holidayList}` : ""}</span>
    <span>${esc(t("footer", { origin: input.origin.replace(/^https?:\/\//, "") }))}</span>
  </footer>
</div>
</body>
</html>
`;
}
