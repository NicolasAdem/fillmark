/**
 * Run one local solve in a worker thread created for this request and ended when it
 * answers (or at the hard cap). HiGHS blocks the thread it runs on for seconds; on the
 * main thread that would stall every other request on the server, so it doesn't run there.
 *
 * Not a pool and not a background worker: the thread lives exactly as long as its request.
 */
import "server-only";
import { Worker } from "node:worker_threads";
import type { SolveRequest, SolveResponse } from "@/lib/types";
import { HARD_CAP_S, type LocalOptions } from "./solve";

/** Past the solver's own cap, give the thread this long to answer before killing it. */
const GRACE_MS = 3_000;

type WorkerReply = { ok: true; res: SolveResponse } | { ok: false; message: string };

export class SolverThreadError extends Error {
  constructor(
    /** startup: the thread died before answering (module load, crash); timeout; solver. */
    public readonly kind: "startup" | "timeout" | "solver",
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "SolverThreadError";
  }
}

export function solveInThread(req: SolveRequest, opts: LocalOptions = {}): Promise<SolveResponse> {
  const capMs = (opts.hardCapS ?? HARD_CAP_S) * 1000 + GRACE_MS;
  return new Promise<SolveResponse>((resolve, reject) => {
    // The URL form lets the bundler emit the worker as its own entry (next build).
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      workerData: { req, opts },
    });
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
      void worker.terminate();
    };
    const timer = setTimeout(
      () => finish(() => reject(new SolverThreadError("timeout", `no answer within ${capMs} ms`))),
      capMs,
    );
    worker.once("message", (msg: WorkerReply) =>
      finish(() =>
        msg.ok ? resolve(msg.res) : reject(new SolverThreadError("solver", msg.message)),
      ),
    );
    worker.once("error", (err) =>
      finish(() => reject(new SolverThreadError("startup", err.message, { cause: err }))),
    );
    worker.once("exit", (code) =>
      finish(() =>
        reject(new SolverThreadError("startup", `solver thread exited with code ${code}`)),
      ),
    );
  });
}
