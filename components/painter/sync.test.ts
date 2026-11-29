import { describe, expect, it } from "vitest";
import type { SaveStatus } from "./types";
import { diffMarks, type MarksDiff, SyncEngine, type SyncTimers } from "./sync";

/** Manual clock so tests control debounce and retries. */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const queue = new Map<number, { at: number; fn: () => void }>();
  const timers: SyncTimers = {
    set: (fn, ms) => {
      const id = ++seq;
      queue.set(id, { at: now + ms, fn });
      return id;
    },
    clear: (h) => void queue.delete(h as number),
  };
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      await new Promise((r) => setTimeout(r, 0));
      const next = [...queue.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      queue.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await Promise.resolve();
      await Promise.resolve();
    }
    now = end;
    await new Promise((r) => setTimeout(r, 0));
  }
  return { timers, advance };
}

describe("diffMarks", () => {
  it("upserts changes and deletes days back to Available", () => {
    expect(
      diffMarks(
        { "2027-01-01": "U", "2027-01-02": "PW" },
        { "2027-01-02": "PN", "2027-01-03": "U" },
      ),
    ).toEqual({
      upserts: [
        { date: "2027-01-02", state: "PN" },
        { date: "2027-01-03", state: "U" },
      ],
      deletes: ["2027-01-01"],
    });
  });
});

describe("SyncEngine", () => {
  it("debounces bursts into one write", async () => {
    const { timers, advance } = fakeTimers();
    const writes: MarksDiff[] = [];
    const engine = new SyncEngine({
      synced: {},
      timers,
      writer: { write: async (d) => void writes.push(d) },
    });
    engine.update({ "2027-01-01": "U" });
    engine.update({ "2027-01-01": "U", "2027-01-02": "U" });
    await advance(300);
    engine.update({ "2027-01-01": "U", "2027-01-02": "U", "2027-01-03": "U" });
    expect(writes).toHaveLength(0);
    await advance(1000);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.upserts).toHaveLength(3);
    expect(engine.pending).toBe(false);
  });

  it("writes nothing when the person undoes back to the saved state", async () => {
    const { timers, advance } = fakeTimers();
    let calls = 0;
    const statuses: SaveStatus[] = [];
    const engine = new SyncEngine({
      synced: { "2027-01-01": "U" },
      timers,
      writer: { write: async () => void calls++ },
      onStatus: (s) => statuses.push(s),
    });
    engine.update({});
    engine.update({ "2027-01-01": "U" });
    await advance(2000);
    expect(calls).toBe(0);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("queues offline edits and retries with backoff, then coalesces", async () => {
    const { timers, advance } = fakeTimers();
    let online = false;
    const writes: MarksDiff[] = [];
    const statuses: SaveStatus[] = [];
    const pending: Array<unknown> = [];
    const engine = new SyncEngine({
      synced: {},
      timers,
      isOnline: () => online,
      onStatus: (s) => statuses.push(s),
      onPending: (m) => pending.push(m),
      writer: {
        write: async (d) => {
          if (!online) throw new Error("offline");
          writes.push(d);
        },
      },
    });
    engine.update({ "2027-02-01": "U" });
    await advance(800);
    expect(statuses).toContain("offline");
    engine.update({ "2027-02-01": "U", "2027-02-02": "PW" });
    await advance(5000);
    expect(writes).toHaveLength(0);
    expect(engine.pending).toBe(true);
    online = true;
    engine.online();
    await advance(10);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.upserts.map((u) => u.date)).toEqual(["2027-02-01", "2027-02-02"]);
    expect(statuses.at(-1)).toBe("saved");
    expect(pending.at(-1)).toBeNull();
  });

  it("writes again when edits arrive during a write", async () => {
    const { timers, advance } = fakeTimers();
    const writes: MarksDiff[] = [];
    let release: () => void = () => {};
    const engine = new SyncEngine({
      synced: {},
      timers,
      writer: {
        write: (d) =>
          new Promise<void>((resolve) => {
            writes.push(d);
            release = resolve;
          }),
      },
    });
    engine.update({ "2027-03-01": "U" });
    await advance(800);
    expect(writes).toHaveLength(1);
    engine.update({ "2027-03-01": "U", "2027-03-02": "U" });
    await advance(800);
    expect(writes).toHaveLength(1); // still in flight
    release();
    await advance(10);
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual({ upserts: [{ date: "2027-03-02", state: "U" }], deletes: [] });
  });
});
