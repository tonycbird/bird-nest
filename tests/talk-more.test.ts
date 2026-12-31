/* What the everyday phrases do (Dec 26 bug hunt), on a real local database. Tuesday Dec 29 2026, 10 AM Pacific. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import * as H from "../src/head/store";
import * as T from "../src/lib/talk";
import { addsNow } from "../src/lib/adds";
import { fillWeek } from "../src/lib/week";

const TUE = "2026-12-29";
const store: Record<string, string> = {};
vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
const thread = () => T.threadNow();
const say = async (t: string) => (await T.say(t)).reply;
const tapChip = async (m: T.Msg, label: string) => { const c = m.chips!.find((x) => x.label === label)!; await T.tapChip(m.id, c); };
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => { vi.setSystemTime(new Date(`${TUE}T18:00:00Z`)); await db.delete(); await db.open(); T.clearThread(); });
const titles = async () => (await db.tasks.toArray()).filter((t) => t.status === "open").map((t) => t.title);
const task = (title: string, x = {}) => H.createTask({ title, when: TUE, ...x });

describe("moving a task to another day", () => {
  it("moves it, no new task; Undo puts it back", async () => {
    const t = await task("Order furnace filters");
    const r = await say("push the filters to Friday");
    expect(r.text).toBe("Order furnace filters moved to Friday."); expect((await db.tasks.get(t.id))?.when).toBe("2027-01-01"); expect(await titles()).toHaveLength(1);
    await tapChip(r, "Undo"); expect((await db.tasks.get(t.id))?.when).toBe(TUE);
  });
  it("two alike: asks which", async () => {
    await task("Order PF filters"); const b = await task("Order CdA filters");
    const r = await say("push the filters to Friday"); expect(r.text).toBe("Which one?");
    await tapChip(r, "Order CdA filters"); expect((await db.tasks.get(b.id))?.when).toBe("2027-01-01"); expect(thread().at(-1)?.text).toBe("Order CdA filters moved to Friday.");
  });
  it("past its due date: says so", async () => { await task("Order filters", { due: "2026-12-31" }); expect((await say("move the filters to Saturday")).text).toMatch(/It's due Thursday, though\.$/); });
  it("nothing like it on the list: it says so, and a yes adds it", async () => {
    const reply = await say("push the filters to Friday"); expect(reply.text).toBe("I don't see “filters” on your list. Add it for Friday?"); expect(await titles()).toEqual([]);
    await say("yes"); expect(await titles()).toEqual(["Filters"]); // it used to add "Push the filters to"
  });
  it("one shared word isn't enough", async () => { const t = await task("Call Dave about the deck stain color"); await say("push the deck repair quote to Friday"); expect((await db.tasks.get(t.id))?.when).toBe(TUE); });
});
describe("people he's waiting on", () => {
  it("got back to me: off the waiting list and onto today", async () => {
    const t = await H.createTask({ title: "Tile quote", waiting: { who: "Dave", since: TUE, followUp: "2027-01-01" } });
    expect((await say("Dave got back to me")).text).toBe("No more waiting on Dave. Tile quote is on today's list."); expect(await db.tasks.get(t.id)).toMatchObject({ waiting: null, when: TUE });
  });
  it("sent the thing: done", async () => { const t = await H.createTask({ title: "Quote", waiting: { who: "Chris", since: TUE, followUp: null } }); await say("Chris sent the quote"); expect((await db.tasks.get(t.id))?.status).toBe("done"); });
  it("never called back: nothing changes", async () => { const t = await H.createTask({ title: "Leak", waiting: { who: "The plumber", since: TUE, followUp: null } }); await say("the plumber never called back"); expect((await db.tasks.get(t.id))?.waiting).toBeTruthy(); });
});
describe("plans", () => {
  it("cancel: his own plan goes, with Undo", async () => {
    await say("haircut Friday at 4"); expect(addsNow()).toHaveLength(1);
    const r = await say("cancel the haircut"); expect(r.text).toBe("Canceled: Haircut, Friday."); expect(addsNow().filter((a) => a.status !== "canceled")).toHaveLength(0);
    await tapChip(r, "Undo"); expect(addsNow().filter((a) => a.status !== "canceled").map((a) => a.title)).toEqual(["Haircut"]);
    await say("move the haircut to Saturday"); expect(addsNow().filter((a) => a.status !== "canceled").map((a) => a.day)).toEqual(["2027-01-02"]);
    await say("cancel the haircut");
  });
  it("a Google event is never touched", async () => {
    await db.calendar.put({ id: "g1|2026-12-30", day: "2026-12-30", start: "09:00", end: "10:00", title: "Staff meeting", all_day: false, calendar: "x", rsvp: "accepted" });
    for (const t of ["cancel the staff meeting", "move the staff meeting to Friday", "move my 9 o'clock to 10 tomorrow"]) expect((await say(t)).text).toBe("Staff meeting is on your Google Calendar, so I leave it to you there.");
    expect(await db.calendar.count()).toBe(1);
  });
});
describe("the rest", () => {
  it("didn't finish: kind, and one tap to tomorrow", async () => {
    const t = await task("Greek paper"); const r = await say("I didn't finish the paper"); expect(r.text).toBe("That's okay. Greek paper is still on your list.");
    await tapChip(r, "Move it to tomorrow"); expect((await db.tasks.get(t.id))?.when).toBe("2026-12-30");
  });
  it("I'm done: what's on now is done; off work ends the work day", async () => {
    await fillWeek(TUE, null); expect((await say("I'm done")).text).toMatch(/ is done\. Nice work\.$/); expect((await say("I'm off work")).text).toMatch(/done|Go home/);
  });
  it("groceries: he asked, so they go on; with no list, one task", async () => {
    expect((await say("add milk and eggs to the grocery list")).text).toBe("Added: Buy milk and eggs.");
    const a = await H.createArea({ name: "Groceries", listMode: "groceries" }); expect((await say("add milk and eggs to the grocery list")).text).toBe("On the grocery list: milk, eggs.");
    expect((await db.tasks.where("areaId").equals(a).toArray()).filter((t) => t.grocery).length).toBe(2); expect((await say("add milk to the shopping list")).text).toBe("That's already on the list.");
  });
  it("a timer says so when Buzz is off", async () => { expect((await say("start a 25 minute timer")).text).toMatch(/Turn on Buzz/); expect(await titles()).toEqual([]); });
  it("hours this week, from his usual week", async () => { expect((await say("how many hours do I work this week?")).text).toMatch(/^\d+(\.\d)? hours this week: /); });
});
