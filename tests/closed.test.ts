/* "Office Closed" on his calendar, Work on his usual week (Dec 29). Perch asks; it never decides. */
import "fake-indexeddb/auto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, type CalEvent } from "../src/lib/db";
import { allDayOn, closedAsk, closesAt, closingOn, shuts, stillWorking, takeClosed } from "../src/lib/closed";
import { fillWeek, kindOf } from "../src/lib/week";
import { clearThread, say, tapChip, threadNow } from "../src/lib/talk";
import { evTitle } from "../src/lib/text";

const TUE = "2026-12-29", WED = "2026-12-30", THU = "2026-12-31", FRI = "2027-01-01", SAT = "2027-01-02";
const ev = (id: string, day: string, title: string, more: Partial<CalEvent> = {}): CalEvent => ({ id: `${id}|${day}`, day, start: null, end: null, title, all_day: true, calendar: "anthony@theheart.online", rsvp: "accepted", location: null, drive: null, ...more });

const store: Record<string, string> = {};
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T19:00:00Z") }); // Tuesday 11 AM
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
  await db.delete(); await db.open(); clearThread();
  for (const d of [WED, THU, FRI, SAT]) await fillWeek(d, null);
});

describe("which titles shut the office", () => {
  it.each([["Office Closed", ""], ["Church offices closed", ""], ["Closed for Christmas", ""], ["No work", ""], ["Office Closes Early 2PM", "14:00"], ["Office closing at 2:30", "14:30"], ["Closing early at noon", "12:00"], ["Office Closes Early", null],
    ["Carpet Cleaning PF", null], ["21 Day Fast", null], ["Late Start Staff Day", null], ["Jalon Closer", null], ["Staff Lunch", null]])("%s", (t, want) => { expect(shuts(t)).toBe(want); });
  it("reads the hour the way he'd mean it", () => { expect(closesAt("Closes early 3pm")).toBe("15:00"); expect(closesAt("Office closes at 1")).toBe("13:00"); });
});

describe("Office Closed, Wednesday to Friday", () => {
  beforeEach(async () => { await db.calendar.bulkPut([WED, THU, FRI].map((d) => ev("off", d, "Office Closed"))); });
  it("asks once for all three days, and says which", async () => {
    const c = (await closingOn([TUE, WED]))!;
    expect(c.days).toEqual([WED, THU, FRI]);
    expect(closedAsk(c, TUE)).toEqual({ when: "Tomorrow through Friday", ask: "Take Work off?", yes: "Days off", no: "I'm working" });
    expect(await kindOf(WED)).toBe("usual"); // nothing changed by itself
  });
  it("yes: three days off, one Undo", async () => {
    const r = await takeClosed((await closingOn([WED]))!, TUE);
    expect(r.text).toBe("Tomorrow through Friday are days off now. Your plans stay.");
    expect(await Promise.all([WED, THU, FRI, SAT].map(kindOf))).toEqual(["off", "off", "off", "usual"]);
    expect(await closingOn([TUE, WED])).toBeNull();
    await r.undo();
    expect(await Promise.all([WED, THU, FRI].map(kindOf))).toEqual(["usual", "usual", "usual"]);
  });
  it("no: it doesn't ask again, but Talk can still offer", async () => {
    const back = stillWorking((await closingOn([WED]))!.id);
    await vi.waitFor(async () => expect(await closingOn([TUE, WED])).toBeNull());
    expect((await closingOn([WED], true))?.title).toBe("Office Closed");
    back();
    await vi.waitFor(async () => expect((await closingOn([TUE, WED]))?.title).toBe("Office Closed"));
  });
  it("says no to it on Google: Perch doesn't ask", async () => {
    await db.calendar.bulkPut([WED, THU, FRI].map((d) => ev("off", d, "Office Closed", { rsvp: "declined" })));
    expect(await closingOn([TUE, WED])).toBeNull();
  });
});

describe("closing early", () => {
  it("offers the time in the title, and ends Work there", async () => {
    await db.calendar.bulkPut([ev("early", WED, "Office Closes Early 2PM", { rsvp: "needsAction" })]);
    const c = (await closingOn([WED]))!;
    expect(closedAsk(c, TUE)).toMatchObject({ when: "Tomorrow", ask: "Done at 2?", yes: "Done at 2" });
    const r = await takeClosed(c, TUE);
    expect(r.text).toBe("Tomorrow: work ends at 2.");
    const work = async () => (await db.blocks.where("day").equals(WED).toArray()).find((b) => !b.deleted_at && /^Work/.test(b.title));
    expect((await work())?.end).toBe("14:00");
    expect(await closingOn([WED])).toBeNull(); // settled
    await r.undo(); expect((await work())?.end).toBe("16:30");
  });
});

describe("the rest of the day's all-day things", () => {
  it("a day long one is said; one that runs for weeks only on its first day", async () => {
    await db.calendar.bulkPut([ev("carpet", THU, "Carpet Cleaning PF"), ...[WED, THU, FRI, SAT, "2027-01-03", "2027-01-04"].map((d) => ev("fast", d, "21 Day Fast"))]);
    expect(await allDayOn(WED)).toEqual(["21 Day Fast"]);
    expect(await allDayOn(THU)).toEqual(["Carpet Cleaning PF"]);
  });
});

describe("asking Talk about that day", () => {
  const chip = async (label: RegExp) => { const m = threadNow().at(-1)!; await tapChip(m.id, m.chips!.find((c) => label.test(c.label))!); return threadNow().at(-1)!; };
  it("says both, and one tap settles it", async () => {
    await db.calendar.bulkPut([...[WED, THU, FRI].map((d) => ev("off", d, "Office Closed")), ev("carpet", WED, "Carpet Cleaning PF")]);
    const { reply } = await say("what do I have tomorrow");
    expect(reply.text).toMatch(/All day: Carpet Cleaning PF\. But “Office Closed” is on your calendar\. Take Work off\?$/);
    expect(reply.chips!.map((c) => c.label)).toEqual(["Days off", "I'm working"]);
    expect((await chip(/Days off/)).text).toBe("Tomorrow through Friday are days off now. Your plans stay.");
    expect(await kindOf(FRI)).toBe("off");
    const again = (await say("what do I have tomorrow")).reply; expect(again.text).not.toMatch(/But/); expect(again.text).toMatch(/Office Closed/);
  });
  it("“yes” and “no” said out loud work too", async () => {
    await db.calendar.bulkPut([ev("off", WED, "Office Closed")]);
    await say("am I working tomorrow"); await say("no"); expect(threadNow().at(-1)!.text).toBe("Okay. Work stays."); expect(await kindOf(WED)).toBe("usual");
    await say("am I working tomorrow"); await say("yes"); expect(threadNow().at(-1)!.text).toBe("Tomorrow is a day off now. Your plans stay."); expect(await kindOf(WED)).toBe("off");
  });
});

describe("church titles", () => {
  it.each([["All Church Prayer||PF Campus || Jalon Closer", "All Church Prayer · PF Campus · Jalon Closer"], ["PF || Chair cleaning ", "PF · Chair cleaning"], ["Staff Lunch ", "Staff Lunch"], ["Hangs @ CDA Coffee", "Hangs @ CDA Coffee"], ["||", "||"]])("%s", (t, want) => { expect(evTitle(t)).toBe(want); });
});
