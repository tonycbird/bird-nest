import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planDump, type DumpItem } from "../src/head/dump-sort";
import type { HeadData, HeadSettings } from "../src/head/types";
import { spokenDumps, type WantItem } from "./spoken-dumps";
import { doerOf } from "../src/lib/dump-do";
import { CTX } from "./everyday-ctx";
/* Tuesday, December 29, 2026, midday: these are about "tomorrow" and "Friday", so the clock stands still. */
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

/* Dec 29. He empties his head in one breath, with no commas: "tomorrow morning at 6:30 I have a meeting with TJ and then I need
   to vacuum the lobby Friday and we're out of milk and my Greek paper is due Monday". Every thing has to come out whole, in
   its own row, on its own day, at its own time, with nothing left behind. The version before this got 10 in 100 of these right. */
const data = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
const doer = doerOf(CTX as never, [], (d) => new Date(d + "T12:00:00Z").getUTCDay() === 1);
const kind = (x: DumpItem) => (x.dest === "today" || x.dest === "date" || x.dest === "later" ? "task" : x.dest);
function right(x: DumpItem, w: WantItem): boolean {
  if (kind(x) !== w.dest || !w.key.test(x.title)) return false;
  if (w.dest === "shop" || w.dest === "fact" || w.dest === "someday") return true;
  if (w.due) return x.due === w.due || x.when === w.due;
  const day = (x.when ?? null) === (w.day ?? null) || (!!w.orDay && x.when === w.orDay), due = !x.due || x.due === w.orDue;
  return day && due && (x.time ?? null) === (w.time ?? null) && (w.dest !== "event" || (x.place ?? undefined) === w.place);
}
function score(n: number, seed: number, loud: number): { dumps: number; items: number; of: number; lost: number; bad: string[] } {
  let dumps = 0, items = 0, of = 0, lost = 0; const bad: string[] = [];
  for (const { said, want } of spokenDumps(n, seed, loud)) {
    const got = planDump(said, data, S, { nowMin: 720, doer }).items, left = [...got]; let ok = 0;
    for (const w of want) { of++; const i = left.findIndex((x) => right(x, w)); if (i >= 0) { left.splice(i, 1); ok++; } else if (!got.some((x) => w.key.test(x.title))) lost++; }
    items += ok;
    if (ok === want.length && !left.length) dumps++; else bad.push(said + "\n→ " + got.map((x) => `${kind(x)}: ${x.title} ${x.when ?? x.due ?? ""} ${x.time ?? ""}`).join(" | "));
  }
  return { dumps, items, of, lost, bad };
}

describe("a whole brain dump, out loud", () => {
  it.each([[7, 0.8, "how he talks: mostly no punctuation"], [23, 1, "one breath, not a comma"], [31, 0.2, "typed, or dictation with its periods"]])("seed %i: everything lands (%s)", (seed, loud) => {
    const N = 1500, s = score(N, seed, loud);
    expect(s.lost, s.bad.slice(0, 3).join("\n\n")).toBe(0); // nothing he says is ever dropped
    expect(s.dumps / N, s.bad.slice(0, 5).join("\n\n")).toBeGreaterThanOrEqual(0.998);
    expect(s.items / s.of).toBeGreaterThanOrEqual(0.9995);
  }, 60000);
});
