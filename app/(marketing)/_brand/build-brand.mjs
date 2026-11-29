/**
 * Generates the static brand files in public/brand from the Geist font (wordmark outlined to
 * paths, so the SVGs need no webfont). Run by hand when the brand changes:
 *
 *   npm i --no-save opentype.js@1.3.4   # not a project dependency; Playwright is
 *   node app/\(marketing\)/_brand/build-brand.mjs
 *
 * Output is committed; nothing here runs in the build.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const opentype = require("opentype.js");
const { chromium } = require("@playwright/test");

const OUT = "public/brand";
mkdirSync(OUT, { recursive: true });

// Accent from docs/BRAND.md: light oklch(0.46 0.2 285), dark oklch(0.7 0.16 287).
const INK = "#241f35";
const PAPER = "#fbfaf7";
const LIGHT = { tile: "#4b36c4", cell: "#ffffff", text: INK };
const DARK = { tile: "#a290f5", cell: "#17151f", text: "#f2efe8" };

/** The mark: a calendar cell (outlined), filled in from the corner. 32 x 32 grid. */
function markBody(c) {
  return (
    `<rect width="32" height="32" rx="9" fill="${c.tile}"/>` +
    `<rect x="7.1" y="7.1" width="17.8" height="17.8" rx="3.6" fill="none" stroke="${c.cell}" stroke-opacity=".62" stroke-width="2.2"/>` +
    `<path d="M7.1 24.9 24.9 7.1v14.2a3.6 3.6 0 0 1-3.6 3.6z" fill="${c.cell}"/>`
  );
}
const markSvg = (c, size = 32) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" role="img" aria-label="Fillmark">${markBody(c)}</svg>\n`;

const font = opentype.loadSync("node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf");
function wordmarkPath(size) {
  const p = font.getPath("Fillmark", 0, 0, size, { kerning: true });
  const box = p.getBoundingBox();
  return { d: p.toPathData(2), box };
}
function logoSvg(c) {
  const size = 25;
  const { d, box } = wordmarkPath(size);
  const gap = 10;
  const x = 32 + gap - box.x1;
  const baseline = 16 + (-box.y1 - -box.y2 === 0 ? 0 : 0) + (-(box.y1 + box.y2) / 2) * -1;
  // Centre the x-height/cap band optically on the mark's centre line.
  const capH = size * 0.71;
  const y = 16 + capH / 2;
  void baseline;
  const w = Math.ceil(32 + gap + (box.x2 - box.x1));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 32" width="${w * 2}" height="64" role="img" aria-label="Fillmark">` +
    markBody(c) +
    `<path transform="translate(${x.toFixed(2)} ${y.toFixed(2)})" d="${d}" fill="${c.text}"/></svg>\n`
  );
}

writeFileSync(`${OUT}/mark.svg`, markSvg(LIGHT));
writeFileSync(`${OUT}/mark-dark.svg`, markSvg(DARK));
writeFileSync(`${OUT}/logo.svg`, logoSvg(LIGHT));
writeFileSync(`${OUT}/logo-dark.svg`, logoSvg(DARK));
// Favicon with light/dark awareness (browsers honour prefers-color-scheme in SVG favicons).
writeFileSync(
  `${OUT}/favicon.svg`,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.t{fill:${LIGHT.tile}}.c{stroke:${LIGHT.cell}}.f{fill:${LIGHT.cell}}@media (prefers-color-scheme:dark){.t{fill:${DARK.tile}}.c{stroke:${DARK.cell}}.f{fill:${DARK.cell}}}</style><rect class="t" width="32" height="32" rx="9"/><rect class="c" x="7.1" y="7.1" width="17.8" height="17.8" rx="3.6" fill="none" stroke-opacity=".62" stroke-width="2.2"/><path class="f" d="M7.1 24.9 24.9 7.1v14.2a3.6 3.6 0 0 1-3.6 3.6z"/></svg>\n`,
);

// ---- Raster assets via headless Chromium -------------------------------------------------
const fontB64 = readFileSync(
  "node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf",
).toString("base64");
const fontR64 = readFileSync("node_modules/geist/dist/fonts/geist-sans/Geist-Regular.ttf").toString(
  "base64",
);

// Year grid art for the OG card: 12 rows x 31 columns, deterministic.
function gridCells() {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const people = ["#332288", "#44aa99", "#cc6677"];
  const dim = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let out = "";
  for (let m = 0; m < 12; m++)
    for (let d = 0; d < 31; d++) {
      if (d >= dim[m]) continue;
      const day = (d + m * 3) % 7;
      const colour = people[(d * 7 + m * 5 + Math.floor(rnd() * 2)) % 3];
      const weekend = day === 5 || day === 6;
      out += `<i style="grid-row:${m + 1};grid-column:${d + 1};background:${colour};opacity:${weekend ? 1 : 0.88}"></i>`;
    }
  return out;
}

const ogHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:G;font-weight:600;src:url(data:font/ttf;base64,${fontB64})}
@font-face{font-family:G;font-weight:400;src:url(data:font/ttf;base64,${fontR64})}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:${PAPER};font-family:G;color:${INK};position:relative;overflow:hidden}
.dots{position:absolute;inset:0;background-image:radial-gradient(#e6e2da 1.5px,transparent 1.5px);background-size:28px 28px}
.brand{position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:16px;font-size:44px;font-weight:600;letter-spacing:-0.02em}
.brand svg{width:56px;height:56px}
h1{position:absolute;left:72px;top:190px;width:600px;font-size:76px;line-height:1.04;font-weight:600;letter-spacing:-0.035em}
h1 em{font-style:normal;color:${LIGHT.tile}}
.sub{position:absolute;left:72px;bottom:64px;font-size:28px;color:#6b6780}
.card{position:absolute;right:64px;top:150px;width:440px;padding:22px;background:#fff;border:2px solid #ebe8e1;border-radius:28px;box-shadow:0 24px 60px -20px rgba(36,31,53,.25)}
.grid{display:grid;grid-template-columns:repeat(31,1fr);grid-template-rows:repeat(12,1fr);gap:3px;height:200px}
.grid i{border-radius:2px;display:block}
.rcpt{margin-top:20px;display:flex;align-items:center;gap:12px;font-size:24px;font-weight:600;color:#1f6b45}
.rcpt b{display:grid;place-items:center;width:34px;height:34px;border-radius:99px;background:#2f9e63;color:#fff;font-size:22px}
.rcpt span{font-weight:400;color:#6b6780;font-size:20px;margin-left:auto}
</style></head><body><div class="dots"></div>
<div class="brand"><svg viewBox="0 0 32 32">${markBody(LIGHT)}</svg>Fillmark</div>
<h1>The fair schedule your whole team <em>signs off on.</em></h1>
<div class="sub">fillmark.ai</div>
<div class="card"><div class="grid">${gridCells()}</div>
<div class="rcpt"><b>✓</b>Fair<span>Same inputs, same schedule</span></div></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(ogHtml);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${OUT}/og.png` });

async function icon(file, size, { padded = false, bg = null } = {}) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  const inner = padded ? Math.round(size * 0.78) : size;
  const off = (size - inner) / 2;
  await p.setContent(
    `<body style="margin:0;background:${bg ?? "transparent"}"><div style="position:absolute;left:${off}px;top:${off}px;width:${inner}px;height:${inner}px">${markSvg(LIGHT, inner)}</div></body>`,
  );
  await p.screenshot({ path: `${OUT}/${file}`, omitBackground: bg === null });
  await p.close();
}
await icon("favicon-16.png", 16);
await icon("favicon-32.png", 32);
await icon("favicon-48.png", 48);
// iOS rounds the corners itself: ship a full-bleed square.
{
  const p = await browser.newPage({ viewport: { width: 180, height: 180 } });
  const full = markBody(LIGHT).replace(
    /<rect width="32" height="32" rx="9"/,
    '<rect width="32" height="32" rx="0"',
  );
  await p.setContent(
    `<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="180" height="180">${full}</svg></body>`,
  );
  await p.screenshot({ path: `${OUT}/apple-touch-icon.png` });
  await p.close();
}
await icon("icon-192.png", 192);
await icon("icon-512.png", 512);
await browser.close();

// favicon.ico: PNG-compressed entries (16, 32, 48), supported by every current browser.
const pngs = [16, 32, 48].map((n) => readFileSync(`${OUT}/favicon-${n}.png`));
const head = Buffer.alloc(6);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(pngs.length, 4);
let offset = 6 + 16 * pngs.length;
const dirs = pngs.map((png, i) => {
  const e = Buffer.alloc(16);
  const n = [16, 32, 48][i];
  e.writeUInt8(n, 0);
  e.writeUInt8(n, 1);
  e.writeUInt16LE(1, 4);
  e.writeUInt16LE(32, 6);
  e.writeUInt32LE(png.length, 8);
  e.writeUInt32LE(offset, 12);
  offset += png.length;
  return e;
});
writeFileSync(`${OUT}/favicon.ico`, Buffer.concat([head, ...dirs, ...pngs]));
console.log("brand assets written to", OUT);
