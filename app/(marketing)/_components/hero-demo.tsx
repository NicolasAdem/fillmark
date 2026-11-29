"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { buildDemoCells, type DemoCell } from "../_lib/demo-data";
import styles from "./hero-demo.module.css";

const MONTHS = "JFMAMJJASOND".split("");
const cells = buildDemoCells();
const COLS = 31;
const ROWS = 12;
const GAP = 2;
const FADE_MS = 200;

type Stage = 0 | 1 | 2 | 3;
/** Stage timeline in ms: [stage, how long it stays]. Loops while visible. */
const TIMELINE: ReadonlyArray<readonly [Stage, number]> = [
  [0, 800],
  [1, 3600],
  [2, 2400],
  [3, 5200],
];

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Reads the theme tokens, so the canvas follows light/dark. */
function readColours(el: HTMLElement) {
  const cs = getComputedStyle(el);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    empty: v("--muted"),
    line: v("--hairline"),
    u: v("--state-u"),
    pw: v("--state-pw"),
    pn: v("--state-pn"),
    pnSoft: v("--state-pn-soft"),
    who: [v("--person-indigo"), v("--person-teal"), v("--person-rose")],
  };
}

function draw(canvas: HTMLCanvasElement, stage: Stage, t: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const c = readColours(canvas);
  const size = (w - GAP * (COLS - 1)) / COLS;
  const rowH = (h - GAP * (ROWS - 1)) / ROWS;
  const r = Math.min(2, size / 4);

  const rect = (cell: DemoCell) => [cell.col * (size + GAP), cell.row * (rowH + GAP)] as const;

  for (const cell of cells) {
    const [x, y] = rect(cell);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.empty;
    ctx.beginPath();
    ctx.roundRect(x, y, size, rowH, r);
    ctx.fill();

    // Layer 1: the availability mark.
    let mark = 0;
    if (cell.state) {
      if (stage === 1) mark = clamp01((t - cell.paintDelay) / FADE_MS);
      else if (stage === 2) mark = 1 - clamp01(t / FADE_MS);
    }
    if (mark > 0 && cell.state) {
      ctx.globalAlpha = mark;
      ctx.fillStyle = cell.state === "u" ? c.u : cell.state === "pw" ? c.pw : c.pnSoft;
      ctx.fill();
      if (cell.state === "pn") {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = c.pn;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let k = -rowH; k < size + rowH; k += 4) {
          ctx.moveTo(x + k, y);
          ctx.lineTo(x + k + rowH, y + rowH);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Layer 2: who works that day.
    let who = 0;
    if (stage === 2) who = clamp01((t - cell.solveDelay) / FADE_MS);
    else if (stage === 3) who = 1;
    if (who > 0) {
      ctx.globalAlpha = who;
      ctx.fillStyle = c.who[cell.person]!;
      ctx.beginPath();
      ctx.roundRect(x, y, size, rowH, r);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Looping product animation, built in code: a year grid (canvas) is painted with everyone's
 * "can't", "would love to" and "rather not", turns into a balanced schedule, and a fairness
 * receipt ticks to Fair. Shows its finished state without JavaScript or under reduced motion;
 * animates only while on screen. The canvas keeps the DOM small (no 372 animated nodes).
 */
export function HeroDemo() {
  const t = useTranslations("marketing.demo");
  const rootRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const stageRef = React.useRef<Stage>(3);
  const [stage, setStageState] = React.useState<Stage>(3);

  React.useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;
    let running = false;

    const paintOnce = () => draw(canvas, stageRef.current, 1e9);
    const setStage = (s: Stage) => {
      stageRef.current = s;
      setStageState(s);
    };

    const animate = (s: Stage) => {
      cancelAnimationFrame(raf);
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = now - t0;
        draw(canvas, s, t);
        const longest = s === 1 ? 3000 : 1800;
        if (t < longest && running) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    const step = () => {
      const [s, hold] = TIMELINE[index % TIMELINE.length]!;
      setStage(s);
      animate(s);
      index += 1;
      timer = setTimeout(step, hold);
    };
    const start = () => {
      if (running) return;
      running = true;
      index = 0;
      step();
    };
    const stop = () => {
      running = false;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      setStage(3);
      paintOnce();
    };

    paintOnce();
    const resize = new ResizeObserver(() => draw(canvas, stageRef.current, 1e9));
    resize.observe(canvas);
    const theme = new MutationObserver(() => draw(canvas, stageRef.current, 1e9));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    let io: IntersectionObserver | undefined;
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    if (!reduced) {
      io = new IntersectionObserver(([entry]) => (entry?.isIntersecting ? start() : stop()), {
        threshold: 0.25,
      });
      io.observe(root);
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      running = false;
      io?.disconnect();
      resize.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, []);

  const rows = [
    { label: t("rowTotal"), val: t("within") },
    { label: t("rowWeekends"), val: t("within") },
    { label: t("rowHolidays"), val: t("within") },
    { label: t("rowNos"), val: t("all") },
  ];

  return (
    <div
      ref={rootRef}
      role="img"
      aria-label={t("label")}
      data-stage={stage}
      className={`${styles.root} w-full max-w-[34rem] rounded-2xl border bg-card p-3 shadow-lg sm:p-4`}
    >
      <div aria-hidden className="flex flex-col gap-3">
        <div className="grid grid-cols-3 gap-1 text-center text-[11px] font-medium sm:text-xs">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              data-n={n}
              className={`${styles.step} rounded-full px-1.5 py-1 leading-tight`}
            >
              {t(`stage${n as 1 | 2 | 3}`)}
            </span>
          ))}
        </div>

        <div className="flex gap-1.5">
          <div className="grid grid-rows-12 gap-[2px] text-[8px] leading-none text-muted-foreground sm:text-[9px]">
            {MONTHS.map((m, i) => (
              <span key={i} className="flex items-center">
                {m}
              </span>
            ))}
          </div>
          <div
            className="relative min-w-0 flex-1"
            style={{ aspectRatio: `${COLS} / ${ROWS * 0.98}` }}
          >
            <canvas ref={canvasRef} className="absolute inset-0 size-full rounded-[3px] bg-muted" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="grid size-3.5 place-items-center rounded-[3px] bg-state-u text-state-u-ink">
              <X className="size-2.5" strokeWidth={3.5} />
            </span>
            {t("legendUnavailable")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="grid size-3.5 place-items-center rounded-[3px] bg-state-pw text-white">
              <Check className="size-2.5" strokeWidth={3.5} />
            </span>
            {t("legendPrefer")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-3.5 rounded-[3px] bg-hatch" />
            {t("legendPreferNot")}
          </span>
        </div>

        <div className="rounded-xl border bg-background p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              {t("receiptTitle")}
            </span>
            <span
              className={`${styles.badge} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold`}
            >
              <Check className="size-3.5" strokeWidth={3.5} />
              {t("fair")}
            </span>
          </div>
          <ul className="flex flex-col gap-1.5 text-xs sm:text-[13px]">
            {rows.map((r, i) => (
              <li
                key={r.label}
                className="flex items-center justify-between gap-2"
                style={{ "--i": i } as React.CSSProperties}
              >
                <span>{r.label}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular text-muted-foreground">{r.val}</span>
                  <span
                    className={`${styles.tick} grid size-4 place-items-center rounded-full bg-state-pw text-white`}
                  >
                    <Check className="size-3" strokeWidth={4} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
