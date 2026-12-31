/* "Skip the gym" is all of it (Dec 30: only the warm-up was skipped), and "skip the gym Friday" works before Friday is laid out. */
import "fake-indexeddb/auto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { fillWeek, weekKeyOf } from "../src/lib/week";
import { addBlock, loadDay } from "../src/lib/river";
import { fillDays } from "../src/lib/autofill";
import { clearThread, say, tapChip, threadNow } from "../src/lib/talk";

const D = "2026-12-29", FRI = "2027-01-01";
const store: Record<string, string> = {};
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T12:30:00Z") }); // 4:30 in the morning, Pacific
  await db.delete(); await db.open(); clearThread(); for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  await fillWeek(D, "05:00");
  for (const [k, t, s, e] of [["warm", "Warm-up", "05:00", "05:30"], ["main", "Legs", "05:30", "06:10"], ["cool", "Cool-down", "06:10", "06:20"]]) await addBlock({ day: D, start: s, end: e, title: t, kind: "body", icon: "lift", steps: [], source_type: "workout", source_id: `${D}|${k}` });
});
const gym = async (d = D) => (await loadDay(d)).filter((b) => b.source_type === "workout").map((b) => `${b.start} ${b.title} ${b.status}`);
const last = () => threadNow().filter((m) => m.who === "nest").at(-1)!;
const ALL = ["05:00 Warm-up open", "05:30 Legs open", "06:10 Cool-down open"];

describe("the gym is one thing", () => {
  it("skipped, all of it, and back with Undo", async () => {
    await say("skip the gym today"); expect(await gym()).toEqual(ALL.map((x) => x.replace("open", "skipped"))); expect(last().text).toBe("Skipped the gym today. Rest counts too.");
    await say("skip the gym today"); expect(last().text).toBe("The gym is already skipped today.");
    const m = threadNow().find((x) => x.chips?.some((c) => c.act === "undo"))!; await tapChip(m.id, m.chips!.find((c) => c.act === "undo")!); expect(await gym()).toEqual(ALL);
  });
  it("by its lift too; one part by its own name stays one part", async () => {
    await say("skip legs today"); expect((await gym()).every((x) => x.endsWith("skipped"))).toBe(true);
  });
  it("only the cool-down", async () => { await say("skip the cool-down today"); expect(await gym()).toEqual([ALL[0], ALL[1], "06:10 Cool-down skipped"]); });
  it("moved, all of it, by the same amount", async () => {
    await say("move the gym to 5 pm today"); expect(await gym()).toEqual(["17:00 Warm-up open", "17:30 Legs open", "18:10 Cool-down open"]); expect(last().text).toMatch(/^The gym is at 5:00 PM/);
    await say("undo"); expect(await gym()).toEqual(ALL);
  });
});
describe("a day that isn't laid out yet", () => {
  it("“skip study Thursday”, said on Tuesday, holds when Thursday comes", async () => {
    const THU = "2026-12-31", study = async () => (await loadDay(THU)).filter((b) => weekKeyOf(b) === "study").map((b) => b.status);
    expect(await loadDay(THU)).toEqual([]); await say("study Thursday"); expect(last().text).toBe("Study is on Thursday."); await say("skip study Thursday"); expect(last().text).toMatch(/^Skipped Study Thursday/); expect(await study()).toEqual(["skipped"]);
    vi.setSystemTime(new Date("2026-12-31T12:30:00Z")); await fillDays(); expect(await study()).toEqual(["skipped"]);
    expect((await loadDay(THU)).filter((b) => weekKeyOf(b) === "work")).toHaveLength(1);
  });
  it("“I work 9 to 6 Friday” too", async () => {
    await say("I work 9 to 6 on Friday"); const w = (await loadDay(FRI)).filter((b) => weekKeyOf(b) === "work"); expect(w.map((b) => `${b.start}-${b.end}`)).toEqual(["09:00-18:00"]);
    vi.setSystemTime(new Date("2027-01-01T12:30:00Z")); await fillDays(); expect((await loadDay(FRI)).filter((b) => weekKeyOf(b) === "work").map((b) => `${b.start}-${b.end}`)).toEqual(["09:00-18:00"]);
  });
});
describe("two days at once", () => {
  const kinds = async () => (await db.settings.where("key").startsWith("swap:").toArray()).filter((x) => x.value).map((x) => `${x.key.slice(5)} ${(x.value as { kind: string }).kind}`).sort();
  it("“I'm off Thursday and Saturday”: both, one Undo", async () => {
    await say("I'm off Thursday and Saturday"); expect(await kinds()).toEqual(["2026-12-31 off", "2027-01-02 off"]);
    await say("undo"); expect(await kinds()).toEqual([]);
  });
  it("“skip study tonight and tomorrow”", async () => {
    await fillWeek("2026-12-30", null); await say("study tonight and tomorrow"); expect(last().text).toBe("Study is on today and tomorrow."); await say("skip study tonight and tomorrow");
    for (const d of [D, "2026-12-30"]) expect((await loadDay(d)).find((b) => weekKeyOf(b) === "study")?.status, d).toBe("skipped");
  });
  it("having the baby on two days isn't being off", async () => { await say("I have the baby Thursday and Saturday"); expect(await kinds()).toEqual([]); });
});
