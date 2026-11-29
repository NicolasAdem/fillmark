import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildCsv } from "./csv";
import { buildXlsx } from "./excel";
import { exportFileName, slug } from "./filenames";
import { sampleInput } from "./fixtures";

async function read(input = sampleInput()) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildXlsx(input)) as unknown as ArrayBuffer);
  return wb;
}

/** Plain text of a cell: strings, numbers, dates and formula results. */
function text(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object" && "result" in v) return String(v.result ?? "");
  return String(v);
}

describe("Excel export", () => {
  it("has the three sheets in order", async () => {
    const wb = await read();
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Calendar", "List", "Stats"]);
  });

  it("matches the snapshot (values and person fills)", async () => {
    const wb = await read();
    const dump = {
      calendar: (() => {
        const ws = wb.getWorksheet("Calendar")!;
        const cells: Record<string, { v: string; fill?: string; holiday?: boolean }> = {};
        ws.eachRow((row) =>
          row.eachCell((c) => {
            const v = text(c);
            // Keep the snapshot readable: skip empty days (a bare day number).
            if (!v || /^\d+$/.test(v)) return;
            const fill = c.fill && c.fill.type === "pattern" ? c.fill.fgColor?.argb : undefined;
            const holiday = c.border?.top?.style === "medium" ? true : undefined;
            cells[c.address] = { v, ...(fill ? { fill } : {}), ...(holiday ? { holiday } : {}) };
          }),
        );
        return cells;
      })(),
      list: (() => {
        const ws = wb.getWorksheet("List")!;
        const rows: string[][] = [];
        for (const n of [1, 2, 3, 4, 185, 359])
          rows.push((ws.getRow(n).values as unknown[]).slice(1).map(String));
        return { rowCount: ws.rowCount, sample: rows };
      })(),
      stats: (() => {
        const ws = wb.getWorksheet("Stats")!;
        const rows: string[][] = [];
        ws.eachRow((row) =>
          rows.push(
            (row.values as unknown[])
              .slice(1)
              .map((v) =>
                v && typeof v === "object" && "result" in v
                  ? `=${String((v as { result: unknown }).result)}`
                  : String(v),
              ),
          ),
        );
        return rows;
      })(),
    };
    expect(dump).toMatchSnapshot();
  });

  it("Calendar: 12 month blocks, who is on, person colours, holidays marked", async () => {
    const ws = (await read()).getWorksheet("Calendar")!;
    const months = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    const found = new Set<string>();
    ws.eachRow((row) => row.eachCell((c) => months.includes(text(c)) && found.add(text(c))));
    expect(found.size).toBe(12);

    const cells: ExcelJS.Cell[] = [];
    ws.eachRow((row) => row.eachCell((c) => cells.push(c)));
    const jan1 = cells.find((c) => text(c) === "1 ★\nAnna");
    expect(jan1).toBeTruthy();
    expect(jan1?.fill).toMatchObject({ fgColor: { argb: "FF332288" } }); // Anna = indigo
    expect(jan1?.border?.top?.style).toBe("medium"); // holiday outline
    expect(cells.find((c) => text(c) === "3\nChloe, Anna")).toBeTruthy();
  });

  it("List: one row per day with date, weekday, holiday and people", async () => {
    const ws = (await read()).getWorksheet("List")!;
    expect(ws.rowCount).toBe(366); // header + 365
    expect(ws.getRow(1).values).toEqual([undefined, "Date", "Weekday", "Holiday", "People on"]);
    expect(text(ws.getRow(2).getCell(1))).toBe("2027-01-01");
    expect(ws.getRow(2).getCell(2).value).toBe("Friday");
    expect(ws.getRow(2).getCell(3).value).toBe("New Year's Day");
    expect(ws.getRow(2).getCell(4).value).toBe("Anna");
    expect(ws.getRow(4).getCell(4).value).toBe("Chloe, Anna");
  });

  it("Stats: per-person numbers and team averages", async () => {
    const ws = (await read()).getWorksheet("Stats")!;
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual([
      "Person",
      "Total days",
      "Weekend days",
      "Holidays",
      "Hours",
      "Longest streak",
      "Preferences honored",
      "Preferences painted",
      "Honored share",
    ]);
    expect(ws.getRow(2).getCell(1).value).toBe("Anna");
    expect(ws.getRow(2).getCell(5).value).toBe(48);
    expect(text(ws.getRow(2).getCell(9))).toBe("0.75");
    expect(ws.getRow(5).getCell(1).value).toBe("Team average");
    expect(text(ws.getRow(5).getCell(2))).toBe("2");
  });
});

describe("CSV export", () => {
  it("is the List sheet: header, 365 days, CRLF, BOM, quoted commas", () => {
    const csv = buildCsv(sampleInput());
    expect(csv.startsWith("﻿Date,Weekday,Holiday,People on\r\n")).toBe(true);
    const lines = csv.trimEnd().split("\r\n");
    expect(lines).toHaveLength(366);
    expect(lines[1]).toBe("2027-01-01,Friday,New Year's Day,Anna");
    expect(lines[3]).toBe('2027-01-03,Sunday,,"Chloe, Anna"');
  });
});

describe("file names", () => {
  it("looks like Fillmark-Dream-Team-2027.xlsx", () => {
    expect(exportFileName({ teamName: "Dream Team", year: 2027 }, "xlsx")).toBe(
      "Fillmark-Dream-Team-2027.xlsx",
    );
    expect(exportFileName({ teamName: "Dream Team", year: 2027 }, "ics", "Anna snapshot")).toBe(
      "Fillmark-Dream-Team-2027-Anna-snapshot.ics",
    );
  });
  it("folds accents and drops unsafe characters", () => {
    expect(slug('Équipe / de garde: "Ψ"')).toBe("Equipe-de-garde");
    expect(slug("🌙🌙")).toBe("Team");
  });
});
