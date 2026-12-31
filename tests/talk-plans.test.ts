import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, type CalEvent } from "../src/lib/db";

/* The answer when he makes a plan (Dec 29: five sentences for one coffee). Now: the plan itself, one thing worth knowing
   at most, and a way to fix it. */
const ls = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) });
vi.stubGlobal("navigator", { onLine: false, userAgent: "test" });
const TODAY = "2026-12-29", TOM = "2026-12-30";
type T = typeof import("../src/lib/talk"); let say: T["say"], tapChip: T["tapChip"], threadNow: T["threadNow"], clearThread: T["clearThread"];
let addsNow: typeof import("../src/lib/adds").addsNow;
const ev = (id: string, day: string, start: string, end: string, title: string, calendar = "anthony@theheart.online"): CalEvent => ({ id: `${id}|${day}`, day, start, end, title, all_day: false, calendar, rsvp: "accepted", location: null, drive: null });
const live = () => addsNow().filter((a) => a.status === "pending");
const chip = async (label: RegExp) => { const m = threadNow().at(-1)!, c = m.chips!.find((x) => label.test(x.label)); if (!c) throw new Error(`no ${label} in ${m.chips?.map((x) => x.label)}`); await tapChip(m.id, c); return threadNow(); };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:20:00Z") }); // Tuesday 12:20 PM Pacific
  ({ say, tapChip, threadNow, clearThread } = await import("../src/lib/talk")); ({ addsNow } = await import("../src/lib/adds"));
  for (const a of [...live()]) { const { cancelAdd } = await import("../src/lib/adds"); await cancelAdd(a.id); }
  clearThread(); ls.clear(); ls.set("nest:cloud-said", TODAY); await db.transaction("rw", db.tables, async () => { for (const t of db.tables) await t.clear(); });
});
afterEach(() => vi.useRealTimers());

describe("the answer is the plan", () => {
  it("his TJ meeting: 6:30 AM, named right, on a card, with nothing else to read", async () => {
    const { reply } = await say("Hey tomorrow I have a meeting at 6:30 in the morning with TJ at Union coffee");
    expect(live()).toMatchObject([{ title: "Meeting with TJ", day: TOM, start: "06:30", end: "07:30", place: "Union Coffee", who: "TJ" }]);
    expect(reply.cards).toMatchObject([{ title: "Meeting with TJ", day: TOM, time: "6:30–7:30 AM", place: "Union Coffee" }]);
    expect(reply.text).toBe("On your calendar: Meeting with TJ · Tomorrow 6:30–7:30 AM at Union Coffee.");
    expect(reply.note ?? "").toBe(""); expect(reply.chips!.map((c) => c.label)).toEqual(["Change", "Undo"]);
    await chip(/Undo/); expect(live()).toEqual([]);
  });
  it("a church-wide calendar he can see isn't his time; one of his own is", async () => {
    await db.settings.put({ key: "day", value: { calendars: ["anthony@theheart.online"] }, updated_at: "x" } as never);
    await db.calendar.bulkPut([ev("y", TOM, "10:00", "11:30", "Heart Youth || Church", "Heart Youth"), ev("s", TOM, "13:00", "14:00", "Staff meeting")]);
    expect((await say("coffee with TJ tomorrow at 10:15 AM")).reply.note).toBe("");
    const r = (await say("lunch with Seth tomorrow at 1 PM")).reply;
    expect(r.note).toBe("That's during Staff meeting."); expect(r.chips!.map((c) => c.label)).toEqual(["Find another time", "Change", "Undo"]);
  });
  it("one note at most, even when it lands on family and on a meeting", async () => {
    await db.calendar.put(ev("s", TOM, "17:30", "18:30", "Budget call"));
    const r = (await say("meeting with Seth tomorrow at 5:30 PM")).reply;
    expect(r.note).toMatch(/^That's (?:over|on) [^.]+\.$/); expect(r.text.match(/\./g)!.length).toBeLessThanOrEqual(2);
  });
  it("morning or night not said: the likely one, and one tap for the other", async () => {
    const { reply } = await say("coffee with Marty Friday at 7");
    expect(live()[0]).toMatchObject({ start: "07:00", end: "08:00" }); expect(reply.chips![0].label).toBe("Make it 7 PM");
    await chip(/Make it 7 PM/); expect(live()).toMatchObject([{ start: "19:00", end: "20:00", day: "2027-01-01" }]);
    const m = threadNow().at(-1)!; expect(m.cards![0].time).toBe("7–8 PM"); expect(m.chips![0].label).toBe("Make it 7 AM"); // the same bubble, changed
    await chip(/Undo/); expect(live()).toEqual([]);
    for (const [said, start] of [["dinner with the Harpers Saturday at 6", "18:00"], ["dentist Thursday at 2", "14:00"], ["staff meeting Thursday at 10", "10:00"]]) { const r = (await say(said)).reply; expect(live().at(-1)!.start).toBe(start); expect(r.chips!.some((c) => /^Make it/.test(c.label))).toBe(false); }
  });
  it("no time said: it asks, with likely ones to tap; all day and never mind both work", async () => {
    const { reply } = await say("lunch with my dad Friday");
    expect(reply.text).toBe("What time is lunch with my dad on Friday?"); expect(reply.chips!.map((c) => c.label)).toEqual(["11:30 AM", "Noon", "12:30 PM", "All day"]); expect(live()).toEqual([]);
    await chip(/Noon/); expect(live()).toMatchObject([{ title: "Lunch with my dad", start: "12:00", end: "13:00", who: "Dad" }]);
    await say("conference January 14"); await chip(/All day/); expect(live().at(-1)).toMatchObject({ title: "Conference", day: "2027-01-14", start: null }); expect(threadNow().at(-1)!.cards![0].time).toBe("All day");
    await say("dentist Thursday"); expect((await say("never mind")).reply.text).toBe("Okay. Nothing added."); expect(live().length).toBe(2);
  });
});

describe("one he already has", () => {
  it("said twice, it isn't made twice", async () => {
    await say("meeting with TJ tomorrow at 6:30 AM at Union Coffee");
    const { reply } = await say("I have a meeting with TJ tomorrow at 6:30 in the morning");
    expect(live().length).toBe(1); expect(reply.note).toBe("Already on your calendar.");
  });
  it("moved: the one he has changes, near the time it was, and Undo puts it back", async () => {
    await say("meeting with TJ tomorrow at 6:30 AM at Union Coffee");
    for (const said of ["move my meeting with TJ to 7", "the meeting with TJ got moved to 7:15", "my meeting with TJ is at 7:30 not 7:15", "change the meeting with TJ to 8 AM", "push my meeting with TJ back an hour"]) { await say(said); expect(live().length, said).toBe(1); }
    expect(live()).toMatchObject([{ title: "Meeting with TJ", day: TOM, start: "09:00", end: "10:00", place: "Union Coffee", who: "TJ" }]);
    expect(threadNow().at(-1)!.note).toBe("Moved from 8 AM.");
    await chip(/Undo/); expect(live()).toMatchObject([{ start: "08:00", day: TOM }]);
    await say("move my meeting with TJ to Thursday"); expect(live()).toMatchObject([{ day: "2026-12-31", start: "08:00", place: "Union Coffee" }]);
  });
  it("on Google already: that one is his", async () => {
    await db.calendar.put(ev("g", TOM, "09:00", "10:00", "Staff meeting"));
    const r = (await say("move the staff meeting to 11")).reply; expect(r.text).toBe("Staff meeting is on your Google Calendar, so I leave it to you there."); expect(r.chips).toEqual([{ label: "Remind me to", act: "task", arg: "Move Staff meeting to 11 AM on Google Calendar" }]);
    expect((await db.calendar.toArray())[0].start).toBe("09:00"); expect(live()).toEqual([]);
    expect((await say("the staff meeting got moved to Thursday at 10")).reply.text).toMatch(/^Staff meeting is on your Google Calendar, so I leave it to you there\./);
  });
});

describe("two things in one breath", () => {
  it("both are done, both are shown, one Undo", async () => {
    const { reply, intent } = await say("I have a meeting tomorrow at 9 and I need to bring the projector");
    expect(intent.k).toBe("few"); expect(live()).toMatchObject([{ title: "Meeting", day: TOM, start: "09:00" }]);
    expect(await db.tasks.toArray()).toMatchObject([{ title: "Bring the projector", when: TOM }]);
    expect(reply.cards!.map((c) => [c.title, c.time])).toEqual([["Meeting", "9–10 AM"], ["Bring the projector", "Tomorrow"]]);
    await chip(/Undo/); expect(live()).toEqual([]); expect(await db.tasks.count()).toBe(0);
  });
  it("two meetings, each with its own time and person", async () => {
    await say("I have two meetings tomorrow, one at 9 with Seth and one at 2 with Chris");
    expect(live().map((a) => [a.title, a.day, a.start])).toEqual([["Meeting with Seth", TOM, "09:00"], ["Meeting with Chris", TOM, "14:00"]]);
  });
  it("the day at the end is for both", async () => {
    await say("I have a meeting at 9 with Seth and then a meeting at 2 with Chris tomorrow");
    expect(live().map((a) => [a.title, a.day, a.start])).toEqual([["Meeting with Seth", TOM, "09:00"], ["Meeting with Chris", TOM, "14:00"]]);
  });
  it("a rehearsal, and unlocking before it, on the same day", async () => {
    await say("There's a wedding rehearsal at the church Friday at 5 so I need to unlock at 4");
    expect(live()).toMatchObject([{ title: "Wedding rehearsal", start: "17:00", place: "the church" }]); expect(await db.tasks.toArray()).toMatchObject([{ title: "Unlock", when: "2027-01-01", time: "16:00" }]);
  });
  it("a story isn't chopped in two: it asks", async () => { expect((await say("I called Dave and he wants a quote by Friday")).intent.k).toBe("dump"); expect(live()).toEqual([]); });
});

describe("a task's time", () => {
  it("morning things are morning, a bare hour gone by is tonight or tomorrow", async () => {
    const t = async (said: string) => { await db.tasks.clear(); await say(said); const [x] = await db.tasks.toArray(); return [x.title, x.when, x.time]; };
    expect(await t("unlock the building at 6 tomorrow")).toEqual(["Unlock the building", TOM, "06:00"]);
    expect(await t("remind me at 6:30 in the morning to salt the walks")).toEqual(["Salt the walks", TOM, "06:30"]);
    expect(await t("call Dave at 8")).toEqual(["Call Dave", TODAY, "20:00"]); // it's past noon: tonight
    expect(await t("leave by 5:30 tomorrow")).toEqual(["Leave", TOM, "05:30"]);
    expect(await t("remind me to call Dave at 3")).toEqual(["Call Dave", TODAY, "15:00"]);
    expect(await t("text TJ that I'll be there at 6:30")).toEqual(["Text TJ that I'll be there at 6:30", null, null]); // the time is in the message
    expect(await t("wake me up at 5")).toEqual(["Wake up", TOM, "05:00"]);
  });
  it("and flips with a tap", async () => {
    await say("take the truck in tomorrow at 8"); expect((await db.tasks.toArray())[0].time).toBe("08:00");
    await chip(/Make it 8 PM/); expect((await db.tasks.toArray())[0]).toMatchObject({ time: "20:00", tod: "evening" }); expect(threadNow().at(-1)!.cards![0].time).toBe("Tomorrow · 8 PM");
  });
});
