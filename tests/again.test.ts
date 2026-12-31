/* He says a thing again (Dec 30). His list, his calendar, his groceries and his prayers never get a second one by accident; and
   when he says something new about it (a day, a time, why), the one he has gets it. */
import "fake-indexeddb/auto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, type CalEvent } from "../src/lib/db";
import { fillWeek } from "../src/lib/week";
import { addPrayer, prayers } from "../src/lib/morning";
import { addsNow } from "../src/lib/adds";
import { clearThread, say, tapChip, threadNow } from "../src/lib/talk";
import { doerFor } from "../src/lib/dump-do";
import { moveItem, planDump } from "../src/head/dump-sort";
import { putAwayItems } from "../src/head/put-away";
import { samePlan, sameTask, twinTask } from "../src/head/same";
import { installRiverBridge } from "../src/head/river-bridge";
import * as H from "../src/head/store";

const TODAY = "2026-12-29", TOM = "2026-12-30", FRI = "2027-01-01";
const store: Record<string, string> = {};
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T18:00:00Z") }); // 10 in the morning
  await db.delete(); await db.open(); clearThread(); for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  for (const d of [TODAY, TOM, FRI]) await fillWeek(d, null);
  installRiverBridge();
});
const dump = async (text: string) => {
  const [data, s] = await Promise.all([H.loadData(), H.loadSettings()]), plan = planDump(text, data, s, { nowMin: 600, doer: await doerFor(data) });
  return { items: plan.items, rows: plan.items.map((x) => `${x.keep ? "+" : "-"} ${x.title}${x.have ? ` [${x.have}]` : ""}`), put: () => putAwayItems(plan.items.filter((i) => i.keep), plan.projects, data) };
};
const open = async () => (await db.tasks.toArray()).filter((t) => t.status === "open").map((t) => `${t.title}${t.when ? ` ${t.when.slice(5)}` : ""}${t.time ? ` ${t.time}` : ""}`).sort();
const ev = (x: Partial<CalEvent>) => db.calendar.put({ id: Math.random().toString(36), day: TOM, start: "06:30", end: "07:30", title: "Meeting with TJ", all_day: false, calendar: "anthony@theheart.online", rsvp: "accepted", location: null, drive: null, ...x } as CalEvent);
const last = () => threadNow().filter((m) => m.who === "nest").at(-1)!;

describe("the same thing", () => {
  it("little words, plurals and one slip of a finger are the same; one word or number swapped is not", () => {
    for (const [a, b] of [["Rent the sod cutter", "rent sod cutter"], ["Pick up the trim boards", "Pick up trim board"], ["Rent the sod cutter", "Rent the sod cuter"], ["Text Abby about the baby's appointment", "Text Abby about the baby's doctor appointment"]]) expect(sameTask(a, b), `${a} = ${b}`).toBe(true);
    for (const [a, b] of [["Call Dave", "Call Mark"], ["Replace the light bulbs in room 204 by the north stairs at Post Falls", "Replace the light bulbs in room 214 by the north stairs at Post Falls"], ["Mop the hallway on the second floor of the Post Falls building tonight", "Mop the hallway on the third floor of the Post Falls building tonight"], ["Read chapter 4 of theology", "Read chapter of theology"], ["Buy paint", "Buy paint brushes and tape"], ["Text Dana", "Text Dane"]]) expect(sameTask(a, b), `${a} ≠ ${b}`).toBe(false);
  });
  it("plans by another name, at the same hour", () => {
    expect(samePlan("Dentist", "Dentist appointment")).toBe(true); expect(samePlan("Meeting with TJ", "Hey I have a meeting in the morning with TJ")).toBe(true);
    expect(samePlan("Coffee with Marty", "Marty", true)).toBe(true); expect(samePlan("Coffee with Marty", "Marty")).toBe(false); expect(samePlan("Meeting", "Staff meeting", true)).toBe(false);
  });
  it("a plain kind of job in someone's project isn't the one he says with no project", async () => {
    const p = await H.createProject({ name: "Jon Wolfe" }); await H.createTask({ title: "Buy materials", projectId: p }); await H.createTask({ title: "Mow the back lawn", projectId: p });
    const all = await db.tasks.toArray(); expect(twinTask("Buy materials", null, all)).toBeUndefined(); expect(twinTask("mow the back lawn", null, all)?.title).toBe("Mow the back lawn");
  });
});

describe("in a dump", () => {
  it("nothing new: left out, and it says where he has it", async () => {
    await H.createTask({ title: "Call Dave" }); await H.createTask({ title: "Change the furnace filters", when: FRI }); await H.createTask({ title: "Buy milk" });
    expect((await dump("I need to call Dave and change the furnace filters and we're out of milk and eggs")).rows).toEqual(["- Call Dave [On your list]", "- Change the furnace filters [On your list for Fri]", "- Milk [On your list]", "+ Eggs"]);
  });
  it("a day, a time or a why: the one he has gets it, and one Undo puts it back", async () => {
    const dave = await H.createTask({ title: "Call Dave", when: TODAY }), f = await H.createTask({ title: "Change the furnace filters" });
    const d = await dump("call Dave tomorrow at 2 and change the furnace filters on Friday and text Marty");
    expect(d.rows).toEqual(["+ Call Dave [On your list. Moves it]", "+ Change the furnace filters [On your list. Moves it]", "+ Text Marty"]);
    const r = await d.put(); expect(r.parts[0]).toBe("2 updated"); expect(await open()).toEqual(["Call Dave 12-30 14:00", "Change the furnace filters 01-01", "Text Marty"]);
    expect((await db.tasks.get(dave.id))?.time).toBe("14:00"); void f;
    await r.undo(); expect(await open()).toEqual(["Call Dave 12-29", "Change the furnace filters"]);
  });
  it("one with a time still ahead is left alone: this is one more", async () => {
    await H.createTask({ title: "Take my pills", when: TOM, time: "08:00" }); await H.createTask({ title: "Water the plants", when: TOM, repeat: { freq: "week", interval: 1, days: [3] } as never });
    const d = await dump("take my pills tomorrow at noon and water the plants Friday at 3"); expect(d.rows).toEqual(["+ Take my pills [Also tomorrow at 8 AM]", expect.stringMatching(/^\+ Water the plants \[Also every/)]);
    await d.put(); expect(await open()).toEqual(["Take my pills 12-30 08:00", "Take my pills 12-30 12:00", "Water the plants 01-01 15:00", "Water the plants 12-30"]);
  });
  it("on his calendar already: not again; at another hour, it says so", async () => {
    await ev({}); await ev({ title: "Dentist appointment", day: FRI, start: "14:00", end: "15:00" });
    const d = await dump("I have a meeting with TJ tomorrow at 6:30 in the morning and dentist Friday at 2 and call Dave"); expect(d.rows).toEqual(["- Meeting with TJ [On your calendar]", expect.stringMatching(/^- Dentist.* \[On your calendar\]$/), "+ Call Dave"]);
    expect((await dump("I have a meeting with TJ tomorrow at 7 in the morning and call Dave")).rows[0]).toBe("+ Meeting with TJ [Also at 6:30 AM]");
    await d.put(); expect(addsNow()).toEqual([]);
  });
  it("an event he declined, or on a calendar he doesn't follow, isn't his", async () => {
    await ev({ rsvp: "declined" }); expect((await dump("meeting with TJ tomorrow at 6:30 in the morning and call Dave")).rows[0]).toBe("+ Meeting with TJ");
  });
  it("a prayer: once, and the news goes in its notes", async () => {
    await addPrayer("Thomas", "His knee.");
    expect((await dump("pray for Thomas and call Dave")).rows[0]).toBe("- Thomas [On your prayer list]");
    const d = await dump("pray for Thomas he's having surgery Thursday and call Dave"); expect(d.rows[0]).toBe("+ Thomas [On your prayer list. Adds the note]");
    const r = await d.put(), p = await prayers(); expect(p).toHaveLength(1); expect(p[0].notes).toMatch(/^His knee\.\n.*surgery/i);
    await r.undo(); expect((await prayers())[0].notes).toBe("His knee.");
  });
  it("his say wins: checked anyway it's a second one; moved to another list it's its own thing", async () => {
    await H.createTask({ title: "Call Dave" }); const d = await dump("call Dave and text Marty"), data = await H.loadData();
    await putAwayItems(d.items.map((x) => ({ ...x, keep: true })), [], data); expect(await open()).toEqual(["Call Dave", "Call Dave", "Text Marty"]);
    const e = (await dump("change the oil Friday and text Marty")).items[0]; expect(moveItem({ ...e, dupOf: "x", adds: true, have: "On your list. Moves it" }, "fact").dupOf).toBeNull();
    expect(moveItem({ ...e, dupOf: "x", adds: true, have: "On your list. Moves it" }, "date", TOM)).toMatchObject({ dupOf: "x", adds: true, when: TOM });
  });
});

describe("in Talk", () => {
  it("the one he has gets the day, with Undo, or a second one if he wants it", async () => {
    await H.createTask({ title: "Call Dave" }); await say("call Dave tomorrow at 2");
    expect(await open()).toEqual(["Call Dave 12-30 14:00"]); expect(last().note).toMatch(/^You had this one already, so I moved it\./); expect(last().cards?.[0]).toMatchObject({ title: "Call Dave", time: "Tomorrow · 2 PM" });
    await tapChip(last().id, last().chips!.find((c) => c.act === "second")!); expect(await open()).toEqual(["Call Dave", "Call Dave 12-30 14:00"]);
  });
  it("nothing new: it says he has it, and offers done", async () => {
    await H.createTask({ title: "Change the furnace filters", when: FRI }); await say("change the furnace filters");
    expect(await open()).toEqual(["Change the furnace filters 01-01"]); expect(last().text).toBe("Change the furnace filters is on your list already, for Friday."); expect(last().chips!.map((c) => c.label).slice(0, 2)).toEqual(["It's done", "Make a second one"]);
    await say("undo"); expect(await open()).toEqual(["Change the furnace filters 01-01"]);
  });
  it("said on Today, with no day of its own, it stays on the day he gave it", async () => {
    await H.createTask({ title: "Call Dave", when: FRI }); await say("call Dave", { defaults: { when: TODAY } }); expect(await open()).toEqual(["Call Dave 01-01"]);
  });
  it("pills at 8, pills at noon: two reminders; no time yet, it gets one", async () => {
    await say("remind me to take my pills tomorrow at 8 am"); await say("remind me to take my pills tomorrow at noon"); expect(await open()).toEqual(["Take my pills 12-30 08:00", "Take my pills 12-30 12:00"]);
    await H.createTask({ title: "Check the boiler" }); await say("remind me to check the boiler in 2 hours"); expect(await open()).toContain("Check the boiler 12-29 12:00");
  });
  it("two things in one breath: one he has, one new", async () => {
    await H.createTask({ title: "Call Dave" }); await say("call Dave and text Marty"); expect(await open()).toEqual(["Call Dave", "Text Marty"]);
    expect(last().cards?.map((c) => `${c.title}: ${c.time}`)).toEqual(["Call Dave: On your list already", "Text Marty: On your list"]);
  });
  it("pray for him twice: one Thomas", async () => {
    await say("pray for Thomas"); await say("pray for Thomas"); expect(await prayers()).toHaveLength(1); expect(last().text).toBe("Thomas is on your prayer list already.");
    await say("pray for Thomas, he's having surgery Thursday"); expect(await prayers()).toHaveLength(1); expect(last().text).toBe("Thomas is on your prayer list. I added that to the notes.");
  });
});
