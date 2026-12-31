/* What Perch does with a dump (Dec 29): the days off, the birthdays, the done things and the prayers happen; the rest goes on
   his list; and one Undo takes back all of it. */
import "fake-indexeddb/auto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { fillWeek, kindOf } from "../src/lib/week";
import { loadDay } from "../src/lib/river";
import { dateStore } from "../src/lib/dates";
import { factStore } from "../src/lib/remember";
import { prayers } from "../src/lib/morning";
import { addsNow } from "../src/lib/adds";
import { clearThread, threadNow } from "../src/lib/talk";
import { doerFor } from "../src/lib/dump-do";
import { moveItem, planDump } from "../src/head/dump-sort";
import { putAwayItems } from "../src/head/put-away";
import * as H from "../src/head/store";

const TODAY = "2026-12-29", FRI = "2027-01-01";
const store: Record<string, string> = {};
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T18:00:00Z") });
  await db.delete(); await db.open(); clearThread(); for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  for (const d of [TODAY, "2026-12-30", FRI]) await fillWeek(d, null);
});
const dump = async (text: string) => {
  const [data, s] = await Promise.all([H.loadData(), H.loadSettings()]), plan = planDump(text, data, s, { nowMin: 600, doer: await doerFor(data) });
  return { plan, put: () => putAwayItems(plan.items.filter((i) => i.keep), plan.projects, data) };
};
const open = async () => (await db.tasks.toArray()).filter((t) => t.status === "open").map((t) => t.title).sort();

describe("skipping what isn't on (Dec 30)", () => {
  it("the gym isn't on today: the review says so, nothing happens, and nothing pings him", async () => {
    const d = await dump("I need to skip the gym today because I'm sore and buy stamps");
    expect(d.plan.items.map((x) => [x.dest, x.title, x.hint ?? ""])).toEqual([["do", "Skip the gym today", "Gym isn't on today"], ["later", "Buy stamps", ""]]);
    await d.put(); expect(threadNow().filter((m) => m.unread)).toEqual([]); expect(await open()).toEqual(["Buy stamps"]);
  });
  it("he said yes to it: it comes off", async () => {
    const { takeExtra } = await import("../src/lib/extras"); await takeExtra(TODAY, "gym", "06:00");
    const d = await dump("skip the gym today"); expect(d.plan.items[0]).toMatchObject({ dest: "do", hint: "Skips gym · today" });
    await d.put(); expect((await loadDay(TODAY)).filter((b) => /gym/i.test(b.title) && b.status === "open" && !b.deleted_at)).toEqual([]);
  });
});

describe("one dump with everything in it", () => {
  const SAID = "okay so I'm off Friday and I already called Dave and Dad's birthday is March 3rd and pray for Thomas he's having surgery Thursday and the boiler guy's name is Rick and I have a meeting with TJ tomorrow at 6:30 in the morning at Union Coffee and we're out of milk and I need to change the furnace filters";
  it("each thing lands where it belongs, and one Undo takes it all back", async () => {
    await H.createTask({ title: "Call Dave" });
    const d = await dump(SAID);
    expect(d.plan.items.map((x) => [x.dest, x.title])).toEqual([["do", "I'm off Friday"], ["do", "I already called Dave"], ["do", "Dad's birthday is March 3rd"], ["pray", "Thomas"], ["fact", "The boiler guy's name is Rick"], ["event", "Meeting with TJ"], ["shop", "Milk"], ["later", "Change the furnace filters"]]);
    const before = { kind: await kindOf(FRI), fri: (await loadDay(FRI)).filter((b) => !b.deleted_at).map((b) => b.title).sort() }, r = await d.put();
    expect(r.parts[0]).toBe("3 done for you");
    expect(await kindOf(FRI)).toBe("off"); expect((await dateStore.all()).map((x) => [x.who, x.md])).toEqual([["Dad", "03-03"]]);
    expect((await prayers()).map((p) => [p.text, p.notes])).toEqual([["Thomas", "He's having surgery Thursday, Dec 31."]]); expect((await factStore.all()).map((f) => f.text)).toEqual(["The boiler guy's name is Rick"]);
    expect(addsNow().filter((a) => a.status !== "canceled").map((a) => [a.title, a.day, a.start])).toEqual([["Meeting with TJ", "2026-12-30", "06:30"]]);
    expect(await open()).toEqual(["Buy milk", "Change the furnace filters"]); // Call Dave is done
    await r.undo();
    expect(await kindOf(FRI)).toBe(before.kind); expect((await loadDay(FRI)).filter((b) => !b.deleted_at).map((b) => b.title).sort()).toEqual(before.fri);
    expect(await dateStore.all()).toEqual([]); expect(await prayers()).toEqual([]); expect(await factStore.all()).toEqual([]);
    expect(addsNow().filter((a) => a.status !== "canceled")).toEqual([]); expect(await open()).toEqual(["Call Dave"]);
  });
  it("what it can't do stays, in his words; what he unchecks doesn't happen", async () => {
    const d = await dump("cancel the haircut and I'm off Friday and call Marty tomorrow and order more salt");
    d.plan.items.find((x) => x.title === "I'm off Friday")!.keep = false;
    await d.put(); expect(await kindOf(FRI)).toBe("usual"); expect(await open()).toEqual(["Call Marty", "Cancel the haircut", "Order more salt"]);
  });
  it("a day off is only news: the milk isn't for Friday, even when Friday was off already", async () => {
    const { swapDay } = await import("../src/lib/week"); await swapDay(FRI, "off");
    const its = (await dump("I'm off Friday and we're out of milk and I need to change the filters")).plan.items;
    expect(its.map((x) => [x.title, x.when])).toEqual([["Milk", null], ["Change the filters", null]]);
    const so = (await dump("I'm off Friday so I want to build the shed and mow the lawn")).plan.items; expect(so.map((x) => [x.title, x.when])).toEqual([["Build the shed", FRI], ["Mow the lawn", FRI]]);
  });
  it("“first we will wake up and check the meat”: getting up isn't a thing to do; with a time it is", async () => {
    expect((await dump("this is my to do list for tomorrow first we will wake up and check the meat and clean the smoker and wrap the gift")).plan.items.map((x) => x.title)).toEqual(["Check the meat", "Clean the smoker", "Wrap the gift"]);
    expect((await dump("I need to get up at 5 tomorrow and check the meat and clean the smoker")).plan.items.map((x) => x.title)[0]).toMatch(/up/i);
  });
  it("moved off “Perch will do”, it's a plain task again", async () => {
    const it0 = (await dump("I'm off Friday and call Marty tomorrow and order more salt")).plan.items[0], t = moveItem(it0, "later");
    expect(it0.act?.k).toBe("day"); expect(t.act).toBeUndefined(); expect(t.hint).toBeUndefined(); expect(t.dest).toBe("later");
  });
  it("a question it has to ask waits in Talk", async () => {
    await H.createTask({ title: "Change the PF filters" }); await H.createTask({ title: "Change the CDA filters" });
    const d = await dump("I finished the filters and call Marty tomorrow and order more salt"), r = await d.put();
    if (r.parts.some((p) => /question/.test(p))) expect(threadNow().at(-1)?.chips?.length).toBeGreaterThan(1); else expect((await db.tasks.toArray()).filter((t) => t.status === "done").length).toBe(1);
  });
});
