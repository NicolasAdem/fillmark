/**
 * Lazy, cached HiGHS (WebAssembly) loader for the Node runtime.
 *
 * The .wasm binary is read from node_modules explicitly, so loading works whether or not the
 * bundler keeps `highs` external (next.config.mjs `serverExternalPackages`).
 *
 * `solve()` is synchronous and blocks the event loop: always pass `time_limit` (seconds),
 * well below Hostinger's 120 s request ceiling. See LIMITS.solveTimeLimitMs.
 */
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import highsLoader, { type Highs } from "highs";

let instance: Promise<Highs> | null = null;

async function wasmBinary(): Promise<ArrayBuffer | undefined> {
  try {
    const buf = await readFile(join(process.cwd(), "node_modules", "highs", "build", "highs.wasm"));
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  } catch {
    return undefined; // fall back to the loader's own lookup
  }
}

export function loadHighs(): Promise<Highs> {
  instance ??= wasmBinary()
    .then((binary) => highsLoader(binary ? { wasmBinary: binary } : undefined))
    .catch((err: unknown) => {
      instance = null;
      throw err;
    });
  return instance;
}
