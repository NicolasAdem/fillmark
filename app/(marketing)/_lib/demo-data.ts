/**
 * Deterministic data for the hero animation: one year as 12 month rows x 31 day columns.
 * Purely decorative (the figure is aria-hidden), so it only has to look believable.
 */
export type CellState = "u" | "pw" | "pn" | null;
export interface DemoCell {
  key: string;
  row: number;
  col: number;
  state: CellState;
  /** Who works that day: 0 Anna, 1 Ben, 2 Chloé. */
  person: 0 | 1 | 2;
  /** Delay (ms) before this cell's availability mark is painted (stage 1). */
  paintDelay: number;
  /** Delay (ms) before the cell turns into its schedule colour (diagonal wave). */
  solveDelay: number;
}

export const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export const PAINT_MS = 2600;
export const SOLVE_MS = 1300;

function prng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function buildDemoCells(): DemoCell[] {
  const rnd = prng(2027);
  // Vacation runs ("can't"): [row, startCol, length]
  const runs: Array<[number, number, number]> = [
    [1, 9, 7],
    [3, 20, 6],
    [5, 4, 8],
    [7, 12, 9],
    [9, 2, 5],
    [11, 16, 9],
    [0, 24, 4],
    [4, 15, 4],
  ];
  const states = new Map<string, CellState>();
  for (const [row, start, len] of runs)
    for (let i = 0; i < len; i++) states.set(`${row}-${start + i}`, "u");
  for (let row = 0; row < 12; row++)
    for (let col = 0; col < DAYS_IN_MONTH[row]!; col++) {
      const k = `${row}-${col}`;
      if (states.has(k)) continue;
      const r = rnd();
      if (r < 0.07) states.set(k, "pw");
      else if (r < 0.15) states.set(k, "pn");
    }

  const cells: DemoCell[] = [];
  let doy = 0;
  const painted: DemoCell[] = [];
  for (let row = 0; row < 12; row++)
    for (let col = 0; col < DAYS_IN_MONTH[row]!; col++, doy++) {
      const state = states.get(`${row}-${col}`) ?? null;
      // Round robin keeps the three people within one day of each other; whoever can't work a
      // given day hands it to the next person.
      let person = (doy % 3) as 0 | 1 | 2;
      if (state === "u" && person === 0) person = (doy % 2 ? 1 : 2) as 1 | 2;
      const cell: DemoCell = {
        key: `${row}-${col}`,
        row,
        col,
        state,
        person,
        paintDelay: 0,
        solveDelay: Math.round(((col + row * 2.5) / (31 + 12 * 2.5)) * SOLVE_MS),
      };
      cells.push(cell);
      if (state) painted.push(cell);
    }
  // Marks appear in reading order, like a brush moving down the year.
  painted.forEach((c, i) => {
    c.paintDelay = Math.round((i / painted.length) * PAINT_MS);
  });
  return cells;
}
