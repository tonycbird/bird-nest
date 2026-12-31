/* The everyday things, all the way through (Dec 29): said, done, answered in a line, and undone. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { fillWeek, weekKeyOf } from "../src/lib/week";
import { loadDay } from "../src/lib/river";
import { clearThread, say, tapChip, threadNow } from "../src/lib/talk";
import { addsNow } from "../src/lib/adds";
import * as H from "../src/head/store";
import type { Task } from "../src/head/types";

const TODAY = "2026-12-29", TOM = "2026-12-30"; // Tuesday (handyman day), Wednesday (work 8 to 4:30)
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
const at = (utc: string) => vi.setSystemTime(new Date(utc));
const store: Record<string, string> = {};
beforeEach(async () => {
  at("2026-12-29T18:00:00Z"); await db.delete(); await db.open(); clearThread(); for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
});
const open = async () => (await db.tasks.toArray()).filter((t) => t.status === "open");
const add = (title: string, x: Partial<Task> = {}) => H.createTask({ title, ...x });
const ev = (id: string, day: string, start: string, end: string, title: string, x = {}) => db.calendar.put({ id, day, start, end, title, all_day: false, rsvp: "accepted", ...x } as never);
const hear = async (t: string) => (await say(t)).reply;
const plan = () => { const a = addsNow().filter((x) => x.status !== "canceled").at(-1); return a ? `${a.title} | ${a.day} ${a.start ?? "all day"}${a.end ? `-${a.end}` : ""}${a.place ? ` @ ${a.place}` : ""}` : "none"; };
const chip = async (label: RegExp) => { const m = [...threadNow()].reverse().find((x) => x.chips?.some((c) => label.test(c.label)))!; await tapChip(m.id, m.chips!.find((c) => label.test(c.label))!); return threadNow().at(-1)!; };

describe("fixing the last thing by saying so", () => {
  it("his TJ meeting, the way it went wrong, and the way he'd fix it", async () => {
    await hear("meeting with TJ tomorrow at 6:30 PM at Union Coffee");
    expect(plan()).toBe("Meeting with TJ | 2026-12-30 18:30-19:30 @ Union Coffee");
    let r = await hear("no, 6:30 in the morning"); expect(plan()).toBe("Meeting with TJ | 2026-12-30 06:30-07:30 @ Union Coffee"); expect(r.text).toMatch(/^Changed: Meeting with TJ/); expect(r.cards?.[0].time).toBe("6:30–7:30 AM");
    r = await hear("actually make it 7"); expect(plan()).toBe("Meeting with TJ | 2026-12-30 07:00-08:00 @ Union Coffee");
    await hear("make it Thursday instead"); expect(plan()).toMatch(/^Meeting with TJ \| 2026-12-31 07:00-08:00/);
    await hear("at Java instead"); expect(plan()).toBe("Meeting with TJ | 2026-12-31 07:00-08:00 @ Java");
    await hear("it's with Marty not TJ"); expect(plan()).toMatch(/^Meeting with Marty \| 2026-12-31/);
    await hear("push it back an hour"); expect(plan()).toMatch(/08:00-09:00/);
    await hear("make it two hours"); expect(plan()).toMatch(/08:00-10:00/);
    await hear("undo that"); expect(plan()).toMatch(/08:00-09:00/);
    await hear("delete that"); expect(plan()).toBe("none");
    expect((await open()).length).toBe(0); // not one stray task from all of that
  });
  it("a task: another day, a time, gone", async () => {
    await hear("call Dave about the quote tomorrow"); await hear("make it Friday"); expect((await open()).map((t) => `${t.title}|${t.when}`)).toEqual(["Call Dave about the quote|2027-01-01"]);
    await hear("at 9"); expect((await open())[0]).toMatchObject({ when: "2027-01-01", time: "09:00" });
    const r = await hear("never mind that one, delete it"); expect(r.text).toMatch(/^Taken off|^Undone/); expect((await open()).length).toBe(0);
  });
  it("yes and no answer what Perch asked; alone they're just okay", async () => {
    expect((await hear("yes")).text).toBe("Okay."); expect((await open()).length).toBe(0);
    await add("Order filters", { when: TOM }); await add("Mop the gym", { when: TOM });
    expect((await hear("clear tomorrow")).text).toMatch(/^2 things tomorrow: (?:Order filters and Mop the gym|Mop the gym and Order filters)\. Move them where\?$/);
    await hear("no"); expect(threadNow().at(-1)!.text).toBe("Kept as it is."); expect((await open()).every((t) => t.when === TOM)).toBe(true);
    await hear("clear tomorrow"); await chip(/^Friday$/); expect((await open()).every((t) => t.when === "2027-01-01")).toBe(true); expect(threadNow().at(-1)!.text).toBe("Moved 2 things to Friday.");
  });
  it("said long after, it isn't about the last thing any more", async () => { await hear("lunch with Marty Thursday at noon"); at("2026-12-29T19:00:00Z"); await hear("make it 7"); expect(plan()).toMatch(/12:00-13:00/); });
});

describe("his days and hours", () => {
  it("off, however he says it, one day or a stretch", async () => {
    for (const d of [TODAY, TOM]) await fillWeek(d, null);
    const kinds = async (d: string) => (await loadDay(d)).filter((b) => !b.deleted_at && b.status === "open").map((b) => weekKeyOf(b));
    expect((await hear("I don't work tomorrow")).text).toMatch(/^Tomorrow is a day off now/); expect(await kinds(TOM)).toContain("dayoff"); expect(await kinds(TOM)).not.toContain("work");
    await hear("undo that"); expect(await kinds(TOM)).toContain("work");
    expect((await hear("the office is closed Wednesday through Friday")).text).toBe("Tomorrow through Friday are days off now. Your plans stay.");
    for (const d of [TOM, "2026-12-31", "2027-01-01"]) expect(await kinds(d), d).toContain("dayoff");
    await hear("undo that"); expect(await kinds(TOM)).toContain("work"); expect(await kinds("2027-01-01")).not.toContain("dayoff");
  });
  it("different hours: Work moves, the drives go with it, what doesn't fit steps aside", async () => {
    await fillWeek(TOM, null); const row = async () => Object.fromEntries((await loadDay(TOM)).filter((b) => !b.deleted_at && b.status === "open").map((b) => [weekKeyOf(b), `${b.start}-${b.end}`]));
    expect((await hear("I start at 6 tomorrow")).text).toBe("Tomorrow: work 6 to 4:30."); expect(await row()).toMatchObject({ work: "06:00-16:30", "drive-in": "05:40-06:00" }); await hear("undo that");
    expect((await hear("I have to work until 8 tomorrow")).text).toBe("Tomorrow: work 8 to 8. Home is off that day."); expect(await row()).toMatchObject({ work: "08:00-20:00", "drive-home": "20:00-20:20" });
    await hear("undo that"); expect(await row()).toMatchObject({ work: "08:00-16:30", family: "17:00-19:00" });
    expect((await hear("I work 10 to 6 tomorrow")).text).toBe("Tomorrow: work 10 to 6."); expect(await row()).toMatchObject({ work: "10:00-18:00", family: "18:30-19:00" });
  });
  it("skipping and moving his own blocks", async () => {
    await fillWeek(TODAY, null); expect((await hear("I can't study tonight")).text).toBe("Study isn't on tonight. Nothing to skip."); // an extra he hadn't said yes to (Dec 30)
    expect((await hear("I'll study tonight")).text).toBe("Study is on tonight."); expect((await hear("I can't study tonight")).text).toMatch(/^Skipped Study tonight\./); await hear("undo that");
    expect((await hear("can we push my study time to 8 tonight")).text).toBe("Study is on tonight at 8 PM.");
  });
});

describe("answers", () => {
  it("what's late", async () => {
    expect((await hear("what's late?")).text).toBe("Nothing's late. You're caught up.");
    await add("Greek paper", { due: "2026-12-26" }); await add("Call Dave", { when: "2026-12-28" }); await add("Mop", { when: TODAY });
    const r = await hear("did I forget anything"); expect(r.text).toBe("2 late: Greek paper, due Saturday; Call Dave, from yesterday."); expect(r.cards?.length).toBe(2);
    await chip(/tomorrow$/); expect((await open()).find((t) => t.title === "Call Dave")!.when).toBe(TOM); expect((await open()).find((t) => t.title === "Greek paper")!.when ?? null).toBeNull();
  });
  it("the weekend, a morning, how a day starts, how long until", async () => {
    await ev("a", "2027-01-02", "07:00", "08:00", "Men's breakfast"); await ev("b", TOM, "06:30", "07:30", "Meeting with TJ"); await ev("c", "2027-01-15", "09:00", "10:00", "Elevator inspection");
    expect((await hear("what's going on this weekend?")).text).toMatch(/^Saturday: Work 2–8, Men's breakfast at 7 AM\.\nSunday: Work 6:30–5\./);
    expect((await hear("do I have anything Friday morning?")).text).toBe("Nothing Friday morning."); expect((await hear("do I have anything tomorrow morning?")).text).toBe("Tomorrow morning: Meeting with TJ at 6:30.");
    expect((await hear("what time does my day start tomorrow")).text).toBe("Tomorrow starts at 6:30 AM with Meeting with TJ.");
    expect((await hear("how long until the elevator inspection?")).text).toBe("Elevator inspection: in 17 days, Friday, January 15 at 9 AM."); expect((await hear("how many days until Christmas")).text).toMatch(/^In 361 days/);
    expect((await hear("what about Thursday?")).text).toMatch(/Thursday/);
  });
  it("where he is, good night, small talk, the date, quick math", async () => {
    await fillWeek(TODAY, null); expect((await hear("I'm home")).text).toMatch(/^Welcome home\. /); expect((await hear("goodnight")).text).toMatch(/^Sleep well, Anthony\. Tomorrow starts at /);
    expect((await hear("what day is it")).text).toBe("It's Tuesday, December 29."); expect((await hear("what's 12 by 14")).text).toBe("168 square feet."); expect((await hear("what time is sunset")).text).toMatch(/^Sun's up at 7:3\d AM, down at 4:0\d PM\.$/);
    expect((await open()).length).toBe(0);
  });
  it("looks through his own things before it asks Claude", async () => {
    await add("Bring chips to small group", { when: TOM }); await ev("m", TODAY, "19:00", "20:00", "Marty coming over to help hang the TV");
    expect((await hear("what do I need to bring to small group?")).text).toBe("Bring chips to small group: Tomorrow."); expect((await hear("who's coming over tonight?")).text).toMatch(/^Marty coming over .*: today at 7 PM\.$/);
    expect((await hear("how many cups in a gallon")).text).not.toMatch(/small group|Marty/);
  });
  it("calls, errands, and what to get at Lowe's", async () => {
    await add("Call Dave"); await add("Text Marty about Sunday", { when: TODAY }); await add("Get deck screws at Lowe's"); await add("Mop the gym");
    expect((await hear("who do I need to call?")).text).toBe("2: Text Marty about Sunday and Call Dave."); expect((await hear("what do I need at Lowe's")).text).toBe("One: Get deck screws at Lowe's.");
  });
});

describe("the grocery list, when he says so", () => {
  beforeEach(async () => { await db.areas.put({ id: "g", name: "Home", listMode: "groceries", archived: false, order: 1 } as never); });
  it("on, off, got it, cleared", async () => {
    await hear("we're out of milk and eggs"); await hear("add bread to the grocery list"); expect((await hear("what's on my grocery list?")).text.replace(/^3 on the list: |\.$/g, "").split(/, | and /).sort()).toEqual(["bread", "eggs", "milk"]);
    expect((await hear("take bread off the grocery list")).text).toBe("Off the list: bread."); expect((await hear("we got the milk")).text).toBe("Checked off: milk.");
    expect((await hear("clear the grocery list")).text).toBe("The grocery list is clear. 1 thing checked off."); await hear("undo that"); expect((await hear("what's on the shopping list")).text).toBe("1 on the list: eggs.");
    expect((await hear("I got a haircut")).text).not.toMatch(/list is|Checked off/);
  });
});

describe("a plain statement is something to do", () => {
  it("the church, the boiler, Mrs. Harper", async () => {
    await hear("the church needs trash bags"); await hear("the PF boiler needs to be looked at"); await hear("Mrs. Harper called about the gate"); await hear("I haven't sent the Harper invoice yet"); await hear("there's a leak in the hallway");
    expect((await open()).map((t) => t.title).sort()).toEqual(["Buy trash bags for the church", "Call Mrs. Harper back about the gate", "Fix the leak in the hallway", "Look at the PF boiler", "Send the Harper invoice"]);
  });
  it("a story isn't", async () => { await hear("I have a question"); await hear("my back hurts"); expect((await open()).length).toBe(0); });
  it("a new list, all at once or a bit at a time", async () => {
    expect((await hear("make a list for camping: tent, bags, stove")).text).toBe("Camping is a list now: 3 things."); expect((await hear("start a packing list for California")).text).toMatch(/^What goes on packing list for California\?/);
    expect((await hear("diapers, wipes, the pack and play and sunscreen")).text).toBe("Packing list for California is a list now: 4 things.");
  });
  it("texting someone: the words are ready to send", async () => { const r = await hear("text Marty I'm on my way"); expect(r.chips?.[0]).toMatchObject({ label: "Text Marty now", act: "sms" }); expect(decodeURIComponent(r.chips![0].arg!)).toMatch(/body=I'm on my way\.$/); });
  it("running late: what's next, and a text ready for whoever is waiting", async () => { await ev("t", TODAY, "11:00", "12:00", "Coffee with Marty"); const r = await hear("I'm running 20 minutes late"); expect(r.text).toBe("Coffee with Marty is at 11 AM, in 1 hour."); expect(r.chips?.[0].label).toBe("Text Marty"); });
});
