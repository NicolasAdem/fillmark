/**
 * Worker-thread entry for one local HiGHS solve. Spawned per request by ./thread.ts and
 * ended as soon as it answers: no pool, nothing long-running.
 */
import { parentPort, workerData } from "node:worker_threads";
import type { SolveRequest } from "@/lib/types";
import { solveWithHighs } from "./local";
import type { LocalOptions } from "./solve";

interface Input {
  req: SolveRequest;
  opts: LocalOptions;
}

const { req, opts } = workerData as Input;
solveWithHighs(req, opts).then(
  (res) => parentPort?.postMessage({ ok: true, res }),
  (err: unknown) =>
    parentPort?.postMessage({
      ok: false,
      message: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
    }),
);
