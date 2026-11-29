/**
 * A tiny sparse MILP builder that emits HiGHS `ModelData` (CSR). Columns and rows are
 * appended in a deterministic order; duplicate column entries in a row are merged.
 */
import type { Highs, ModelData } from "highs";

export const INF = Infinity;

export class LinearProgram {
  readonly lb: number[] = [];
  readonly ub: number[] = [];
  readonly cost: number[] = [];
  readonly integer: number[] = [];
  readonly rowLb: number[] = [];
  readonly rowUb: number[] = [];
  readonly starts: number[] = [0];
  readonly index: number[] = [];
  readonly value: number[] = [];
  offset = 0;
  /** Objective contributions per named tier (diagnostics and tests). */
  readonly tiers = new Map<string, { cost: Map<number, number>; offset: number }>();
  private tier(name: string) {
    let t = this.tiers.get(name);
    if (!t) {
      t = { cost: new Map(), offset: 0 };
      this.tiers.set(name, t);
    }
    return t;
  }
  /** Add cost to a column, attributed to `tier`. */
  cost_(col: number, cost: number, tier: string) {
    if (cost === 0) return;
    this.cost[col]! += cost;
    const t = this.tier(tier).cost;
    t.set(col, (t.get(col) ?? 0) + cost);
  }
  offset_(value: number, tier: string) {
    this.offset += value;
    this.tier(tier).offset += value;
  }
  /** Objective value split by tier for a column vector. */
  breakdown(col: ArrayLike<number>): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [name, t] of this.tiers) {
      let z = t.offset;
      for (const [c, w] of t.cost) z += w * col[c]!;
      out[name] = Math.round(z * 100) / 100;
    }
    return out;
  }

  get numCols() {
    return this.lb.length;
  }
  get numRows() {
    return this.rowLb.length;
  }

  addVar(lb: number, ub: number, cost = 0, integer = false): number {
    this.lb.push(lb);
    this.ub.push(ub);
    this.cost.push(cost);
    this.integer.push(integer ? 1 : 0);
    return this.lb.length - 1;
  }

  addBinary(cost = 0): number {
    return this.addVar(0, 1, cost, true);
  }

  addCost(col: number, cost: number) {
    this.cost[col]! += cost;
  }

  /** lb <= sum(val[i] * x[idx[i]]) <= ub. Returns the row index, or -1 when empty. */
  addRow(lb: number, ub: number, idx: readonly number[], val: readonly number[]): number {
    const merged = new Map<number, number>();
    for (let i = 0; i < idx.length; i++) {
      merged.set(idx[i]!, (merged.get(idx[i]!) ?? 0) + val[i]!);
    }
    const cols = [...merged.keys()].filter((c) => merged.get(c) !== 0).sort((a, b) => a - b);
    if (cols.length === 0) return -1;
    for (const c of cols) {
      this.index.push(c);
      this.value.push(merged.get(c)!);
    }
    this.starts.push(this.index.length);
    this.rowLb.push(lb);
    this.rowUb.push(ub);
    return this.rowLb.length - 1;
  }

  toModelData(highs: Highs): ModelData {
    const inf = highs.infinity;
    const fix = (v: number) => (v === Infinity ? inf : v === -Infinity ? -inf : v);
    return {
      numCols: this.numCols,
      numRows: this.numRows,
      sense: highs.constants.objectiveSense.minimize,
      offset: this.offset,
      colCost: Float64Array.from(this.cost),
      colLower: Float64Array.from(this.lb, fix),
      colUpper: Float64Array.from(this.ub, fix),
      rowLower: Float64Array.from(this.rowLb, fix),
      rowUpper: Float64Array.from(this.rowUb, fix),
      matrix: {
        format: "csr",
        numRows: this.numRows,
        numCols: this.numCols,
        starts: Int32Array.from(this.starts),
        indices: Int32Array.from(this.index),
        values: Float64Array.from(this.value),
      },
      integrality: Int32Array.from(this.integer) as unknown as ModelData["integrality"],
    };
  }

  /** Evaluate the objective for a full column vector (used to rank starts). */
  objective(col: ArrayLike<number>): number {
    let z = this.offset;
    for (let j = 0; j < this.numCols; j++) z += this.cost[j]! * col[j]!;
    return z;
  }
}
