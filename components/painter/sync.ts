/**
 * Autosave for the painter: optimistic UI, debounced writes, offline queue with retry.
 *
 * The queue is implicit: the engine remembers what the server has (`synced`) and what the
 * person wants (`desired`). Every flush writes the difference, so a hundred brush strokes
 * while offline become one small write when the connection comes back, and nothing can be
 * applied twice or out of order.
 */
import type { AvailabilityState, ISODate } from "@/lib/types";
import type { Marks, SaveStatus } from "./types";

export interface MarksDiff {
  upserts: Array<{ date: ISODate; state: AvailabilityState }>;
  /** Dates that went back to Available: their rows are deleted. */
  deletes: ISODate[];
}

export function diffMarks(from: Marks, to: Marks): MarksDiff {
  const upserts: MarksDiff["upserts"] = [];
  const deletes: ISODate[] = [];
  for (const [date, state] of Object.entries(to)) {
    if (from[date] !== state) upserts.push({ date, state });
  }
  for (const date of Object.keys(from)) if (!(date in to)) deletes.push(date);
  upserts.sort((a, b) => a.date.localeCompare(b.date));
  deletes.sort();
  return { upserts, deletes };
}

export function isEmptyDiff(diff: MarksDiff): boolean {
  return diff.upserts.length === 0 && diff.deletes.length === 0;
}

/** Where marks are written: Supabase in real teams, memory in /t/demo. */
export interface MarksWriter {
  write(diff: MarksDiff): Promise<void>;
}

export interface SyncTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const defaultTimers: SyncTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface SyncEngineOptions {
  writer: MarksWriter;
  /** What the server already has. */
  synced: Marks;
  onStatus?: (status: SaveStatus, info: { retryInMs?: number }) => void;
  /** Called whenever the unsynced difference changes (persist it to survive a reload). */
  onPending?: (desired: Marks | null) => void;
  debounceMs?: number;
  timers?: SyncTimers;
  isOnline?: () => boolean;
}

const RETRY_STEPS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

export class SyncEngine {
  private synced: Marks;
  private desired: Marks;
  private timer: unknown = null;
  private inFlight: Promise<void> | null = null;
  private attempts = 0;
  private disposed = false;
  private readonly o: Required<Omit<SyncEngineOptions, "onStatus" | "onPending">> &
    Pick<SyncEngineOptions, "onStatus" | "onPending">;

  constructor(options: SyncEngineOptions) {
    this.o = {
      debounceMs: 700,
      timers: defaultTimers,
      isOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
      ...options,
    };
    this.synced = options.synced;
    this.desired = options.synced;
  }

  get pending(): boolean {
    return !isEmptyDiff(diffMarks(this.synced, this.desired));
  }

  /** Tell the engine what the person's marks are now. Cheap; call on every change. */
  update(marks: Marks): void {
    if (this.disposed || marks === this.desired) return;
    this.desired = marks;
    const pending = this.pending;
    this.o.onPending?.(pending ? marks : null);
    if (!pending) {
      if (!this.inFlight) {
        this.cancelTimer();
        this.o.onStatus?.("saved", {});
      }
      return;
    }
    this.schedule(this.o.debounceMs);
  }

  /** Write now (also used by the `online` event and before leaving the page). */
  flush(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    this.cancelTimer();
    if (this.inFlight) return this.inFlight;
    const target = this.desired;
    const diff = diffMarks(this.synced, target);
    if (isEmptyDiff(diff)) {
      this.o.onStatus?.("saved", {});
      return Promise.resolve();
    }
    this.o.onStatus?.("saving", {});
    this.inFlight = this.o.writer
      .write(diff)
      .then(() => {
        this.attempts = 0;
        this.synced = target;
        this.inFlight = null;
        if (this.disposed) return;
        if (this.pending) {
          this.schedule(0);
        } else {
          this.o.onPending?.(null);
          this.o.onStatus?.("saved", {});
        }
      })
      .catch(() => {
        this.inFlight = null;
        if (this.disposed) return;
        const wait = RETRY_STEPS_MS[Math.min(this.attempts, RETRY_STEPS_MS.length - 1)]!;
        this.attempts++;
        this.o.onStatus?.(this.o.isOnline() ? "error" : "offline", { retryInMs: wait });
        this.schedule(wait);
      });
    return this.inFlight;
  }

  /** The browser came back online: retry straight away. */
  online(): void {
    if (this.pending) {
      this.attempts = 0;
      void this.flush();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer();
  }

  private schedule(ms: number) {
    this.cancelTimer();
    this.timer = this.o.timers.set(() => {
      this.timer = null;
      void this.flush();
    }, ms);
  }

  private cancelTimer() {
    if (this.timer !== null) this.o.timers.clear(this.timer);
    this.timer = null;
  }
}
