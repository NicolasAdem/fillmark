// Bundles the solver's worker-thread entry (lib/solver/worker.ts) into one plain ESM file,
// worker-dist/solver-worker.mjs, that `new Worker(path)` can load without Next's bundler:
// webpack renames worker chunks (`/_next/6853.js`) to paths that don't exist at run time.
// `highs` stays external (it reads its .wasm from node_modules). Runs before `next build`.
import { build } from "esbuild";

await build({
  entryPoints: ["lib/solver/worker.ts"],
  outfile: "worker-dist/solver-worker.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: ["highs"],
  logLevel: "warning",
  // `server-only` throws outside Next's server condition; this file only ever runs on the server.
  plugins: [
    {
      name: "server-only-noop",
      setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({
          path: "server-only",
          namespace: "noop",
        }));
        b.onLoad({ filter: /.*/, namespace: "noop" }, () => ({ contents: "", loader: "js" }));
      },
    },
  ],
  // CJS deps (next-intl internals) bundled into ESM may need require().
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});
