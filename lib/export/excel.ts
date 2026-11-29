/**
 * The Excel workbook: "Calendar" (12 month blocks), "List" and "Stats", styled with the
 * person colours. exceljs is pure JavaScript, so it runs on plain Node hosting.
 */
import ExcelJS from "exceljs";
import { PERSON_PALETTE } from "@/lib/brand";
import { dateRange, isoWeekday, parseISODate } from "@/lib/dates";
import { timeZone } from "@/lib/i18n/config";
import { formattingLocale, weekdayLabels } from "@/lib/i18n/format";
import { getTranslator } from "@/lib/i18n/translator";
import type { ISODate, MemberStats, PersonColor } from "@/lib/types";
import { listRows } from "./rows";
import type { ExportInput, ExportMember } from "./types";

const INK = "FF1F2230";
const MUTED = "FF6B7080";
const HAIRLINE = "FFD9D6CE";
const PAPER = "FFFBFAF7";
const HEADER_FILL = "FF332288";

const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;
const fillFor = (color: PersonColor): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: argb(PERSON_PALETTE[color].fill) },
});
const inkFor = (color: PersonColor) => argb(PERSON_PALETTE[color].ink);
const thin = { style: "thin", color: { argb: HAIRLINE } } as const;
const box = { top: thin, left: thin, bottom: thin, right: thin } as const;

const MONTHS_ACROSS = 3;
const BLOCK_COLS = 7;

function utc(date: ISODate): Date {
  return parseISODate(date);
}

export async function buildWorkbook(input: ExportInput): Promise<ExcelJS.Workbook> {
  const t = getTranslator("export.excel");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Fillmark";
  wb.title = t("workbookTitle", { team: input.teamName, year: input.year });
  wb.created = utc(`${input.year}-01-01`);
  wb.modified = utc(`${input.year}-01-01`);

  addCalendarSheet(wb, input);
  addListSheet(wb, input);
  addStatsSheet(wb, input);
  return wb;
}

export async function buildXlsx(input: ExportInput): Promise<Buffer> {
  const wb = await buildWorkbook(input);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* -------------------------------------------------------------------------- */
/* Calendar                                                                   */
/* -------------------------------------------------------------------------- */

function addCalendarSheet(wb: ExcelJS.Workbook, input: ExportInput) {
  const t = getTranslator("export.excel");
  const ws = wb.addWorksheet(t("sheetCalendar"), {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.4, right: 0.4, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });
  const byId = new Map(input.members.map((m) => [m.id, m]));
  const monthFmt = new Intl.DateTimeFormat(formattingLocale(input.country), {
    month: "long",
    timeZone,
  });
  const labels = weekdayLabels(input.weekStart, "short", input.country);

  const totalCols = MONTHS_ACROSS * BLOCK_COLS + (MONTHS_ACROSS - 1);
  for (let c = 1; c <= totalCols; c++) {
    ws.getColumn(c).width = c % (BLOCK_COLS + 1) === 0 ? 2 : 11;
  }

  // Title + legend.
  ws.mergeCells(1, 1, 1, totalCols);
  const title = ws.getCell(1, 1);
  title.value = t("calendarTitle", { team: input.teamName, year: input.year });
  title.font = { size: 18, bold: true, color: { argb: INK } };
  ws.getRow(1).height = 30;

  let legendCol = 1;
  for (const m of input.members) {
    const cell = ws.getCell(2, legendCol);
    cell.value = m.name;
    cell.fill = fillFor(m.color);
    cell.font = { bold: true, color: { argb: inkFor(m.color) } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = box;
    legendCol += 1;
    if (legendCol % (BLOCK_COLS + 1) === 0) legendCol += 1; // skip spacer columns
  }
  ws.getRow(2).height = 20;
  ws.mergeCells(3, 1, 3, totalCols);
  const note = ws.getCell(3, 1);
  note.value = t("calendarLegend");
  note.font = { size: 9, italic: true, color: { argb: MUTED } };

  const FIRST_ROW = 5;
  const BLOCK_ROWS = 9; // title, weekdays, 6 weeks, spacer
  for (let month = 1; month <= 12; month++) {
    const blockRow = Math.floor((month - 1) / MONTHS_ACROSS);
    const blockCol = (month - 1) % MONTHS_ACROSS;
    const top = FIRST_ROW + blockRow * BLOCK_ROWS;
    const left = 1 + blockCol * (BLOCK_COLS + 1);

    ws.mergeCells(top, left, top, left + BLOCK_COLS - 1);
    const head = ws.getCell(top, left);
    head.value = monthFmt.format(utc(`${input.year}-${String(month).padStart(2, "0")}-01`));
    head.font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    head.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    ws.getRow(top).height = 22;

    labels.forEach((l, i) => {
      const c = ws.getCell(top + 1, left + i);
      c.value = l.label;
      c.font = { bold: true, size: 9, color: { argb: MUTED } };
      c.alignment = { horizontal: "center" };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PAPER } };
    });

    const first = `${input.year}-${String(month).padStart(2, "0")}-01`;
    const lastDay = new Date(Date.UTC(input.year, month, 0)).getUTCDate();
    const last = `${input.year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    const offset = (isoWeekday(first) - input.weekStart + 7) % 7;

    for (const date of dateRange(first, last)) {
      const index = offset + Number(date.slice(8)) - 1;
      const row = top + 2 + Math.floor(index / 7);
      const col = left + (index % 7);
      const cell = ws.getCell(row, col);
      const people = (input.assignments[date] ?? [])
        .map((id) => byId.get(id))
        .filter((p): p is ExportMember => !!p);
      const holiday = input.holidays[date];

      cell.value = [
        `${Number(date.slice(8))}${holiday ? " ★" : ""}`,
        people.map((p) => p.name).join(", "),
      ]
        .filter(Boolean)
        .join("\n");
      cell.alignment = { wrapText: true, vertical: "top", horizontal: "left" };
      cell.border = box;
      const lead = people[0];
      if (lead) {
        cell.fill = fillFor(lead.color);
        cell.font = { size: 9, bold: true, color: { argb: inkFor(lead.color) } };
      } else {
        cell.font = { size: 9, color: { argb: INK } };
      }
      if (holiday) {
        const strong = { style: "medium", color: { argb: INK } } as const;
        cell.border = { top: strong, left: strong, bottom: strong, right: strong };
        cell.note = holiday;
      }
    }
    for (let w = 0; w < 6; w++) ws.getRow(top + 2 + w).height = 34;
  }
}

/* -------------------------------------------------------------------------- */
/* List                                                                       */
/* -------------------------------------------------------------------------- */

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    c.alignment = { vertical: "middle" };
  });
  row.height = 22;
}

function addListSheet(wb: ExcelJS.Workbook, input: ExportInput) {
  const t = getTranslator("export.excel");
  const ws = wb.addWorksheet(t("sheetList"), {
    views: [{ state: "frozen", ySplit: 1, showGridLines: false }],
    pageSetup: {
      orientation: "portrait",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  ws.columns = [
    { header: t("colDate"), key: "date", width: 13 },
    { header: t("colWeekday"), key: "weekday", width: 14 },
    { header: t("colHoliday"), key: "holiday", width: 26 },
    { header: t("colPeople"), key: "people", width: 30 },
  ];
  styleHeader(ws.getRow(1));
  ws.autoFilter = { from: "A1", to: "D1" };

  for (const r of listRows(input)) {
    const row = ws.addRow({
      date: utc(r.date),
      weekday: r.weekday,
      holiday: r.holiday,
      people: r.people.map((p) => p.name).join(", "),
    });
    row.getCell("date").numFmt = "yyyy-mm-dd";
    row.getCell("date").alignment = { horizontal: "left" };
    row.eachCell((c) => (c.border = { bottom: thin }));
    const lead = r.people[0];
    if (lead) {
      const c = row.getCell("people");
      c.fill = fillFor(lead.color);
      c.font = { bold: true, color: { argb: inkFor(lead.color) } };
    }
    if (r.holiday) row.getCell("holiday").font = { bold: true, color: { argb: INK } };
    if (isoWeekday(r.date) >= 6) row.getCell("weekday").font = { color: { argb: MUTED } };
  }
}

/* -------------------------------------------------------------------------- */
/* Stats                                                                      */
/* -------------------------------------------------------------------------- */

function addStatsSheet(wb: ExcelJS.Workbook, input: ExportInput) {
  const t = getTranslator("export.excel");
  const ws = wb.addWorksheet(t("sheetStats"), {
    views: [{ state: "frozen", ySplit: 1, showGridLines: false }],
  });
  ws.columns = [
    { header: t("colPerson"), key: "person", width: 20 },
    { header: t("colDays"), key: "total", width: 12 },
    { header: t("colWeekends"), key: "weekends", width: 12 },
    { header: t("colHolidays"), key: "holidays", width: 12 },
    { header: t("colHours"), key: "hours", width: 10 },
    { header: t("colLongest"), key: "streak", width: 16 },
    { header: t("colPrefHonored"), key: "pref", width: 22 },
    { header: t("colPrefPainted"), key: "prefTotal", width: 22 },
    { header: t("colPrefShare"), key: "share", width: 16 },
  ];
  styleHeader(ws.getRow(1));

  const people = input.members;
  people.forEach((m, i) => {
    const s = input.stats[m.id];
    const r = i + 2;
    const row = ws.addRow({
      person: m.name,
      total: s?.total ?? 0,
      weekends: s?.weekends ?? 0,
      holidays: s?.holidays ?? 0,
      hours: s?.hours ?? 0,
      streak: s?.longestStreak ?? 0,
      pref: s?.prefHonored ?? 0,
      prefTotal: s?.prefTotal ?? 0,
      share: {
        formula: `IF(H${r}=0,"",G${r}/H${r})`,
        result: s && s.prefTotal > 0 ? s.prefHonored / s.prefTotal : "",
      },
    });
    row.getCell("person").fill = fillFor(m.color);
    row.getCell("person").font = { bold: true, color: { argb: inkFor(m.color) } };
    row.getCell("share").numFmt = "0%";
    row.eachCell((c) => (c.border = { bottom: thin }));
  });

  if (people.length > 0) {
    const first = 2;
    const last = people.length + 1;
    const sum = (pick: (s: MemberStats) => number) =>
      people.reduce((acc, m) => acc + (input.stats[m.id] ? pick(input.stats[m.id]!) : 0), 0);
    const avg = (letter: string, pick: (s: MemberStats) => number) => ({
      formula: `AVERAGE(${letter}${first}:${letter}${last})`,
      result: sum(pick) / people.length,
    });
    const prefHonored = sum((s) => s.prefHonored);
    const prefTotal = sum((s) => s.prefTotal);
    const row = ws.addRow({
      person: t("rowTeamAverage"),
      total: avg("B", (s) => s.total),
      weekends: avg("C", (s) => s.weekends),
      holidays: avg("D", (s) => s.holidays),
      hours: avg("E", (s) => s.hours),
      streak: avg("F", (s) => s.longestStreak),
      pref: avg("G", (s) => s.prefHonored),
      prefTotal: avg("H", (s) => s.prefTotal),
      share: {
        formula: `IF(SUM(H${first}:H${last})=0,"",SUM(G${first}:G${last})/SUM(H${first}:H${last}))`,
        result: prefTotal > 0 ? prefHonored / prefTotal : "",
      },
    });
    row.font = { bold: true, color: { argb: INK } };
    for (const k of ["total", "weekends", "holidays", "hours", "streak", "pref", "prefTotal"]) {
      row.getCell(k).numFmt = "0.0";
    }
    row.getCell("share").numFmt = "0%";
    row.eachCell((c) => (c.border = { top: { style: "medium", color: { argb: INK } } }));
    const noteCell = ws.getRow(row.number + 2).getCell(1);
    noteCell.value = t("statsNote");
    noteCell.font = { size: 9, italic: true, color: { argb: MUTED } };
  }
}
