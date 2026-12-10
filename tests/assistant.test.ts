import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db, type CalEvent } from "../src/lib/db";
import { answer, doublesIn, laySaid, saidNow, toAnswer } from "../src/lib/answers";
import { driveFor, placeDrives } from "../src/lib/drives";
import { fillCalendar } from "../src/lib/autofill";
import { loadDay } from "../src/lib/river";

const ME = "anthony@theheart.online";
const picked = new Set([ME]);
const D = "2099-03-04", T = "2099-03-03";
const ev = (id: string, start: string | null, end: string | null, title: string, x: Partial<CalEvent> = {}): CalEvent =>
  ({ id: `${id}|${D}`, day: D, start, end, title, all_day: !start, calendar: ME, rsvp: "accepted", ...x });

beforeEach(async () => { await db.delete(); await db.open(); });

describe("what needs his answer", () => {
  it("lists invites he hasn't answered, not reminders, not the church's calendar, not past ones", () => {
    const list = toAnswer([
      ev("lunch", "12:00", "13:30", "Youth Pastor Lunch", { rsvp: "needsAction" }),
      ev("due", "09:00", "09:00", "Expense Reports Due", { rsvp: "needsAction" }),
      ev("church", "10:00", "11:00", "Church thing", { rsvp: "needsAction", calendar: "heartofthecitychurch@gmail.com" }),
      ev("chapel", "08:30", "09:30", "Staff Chapel"),
      { ...ev("old", "06:00", "07:00", "Early", { rsvp: "needsAction" }), day: T, id: `old|${T}` },
    ], picked, T, 8 * 60);
    expect(list.map((e) => e.title)).toEqual(["Youth Pastor Lunch"]);
  });
  it("finds two meetings that overlap 15 minutes or more", () => {
    const d = doublesIn([
      ev("d1", "09:00", "10:00", "Staff Chapel"),
      ev("d2", "09:15", "10:00", "Budget review", { rsvp: "needsAction" }),
      ev("d3", "09:50", "11:00", "Walkthrough"),
      ev("d4", "09:00", "09:00", "Expense Reports Due"),
      ev("d5", "09:00", "10:00", "Declined one", { rsvp: "declined" }),
    ], picked, T, 0);
    expect(d.map((p) => [p.a.title, p.b.title])).toEqual([["Staff Chapel", "Budget review"]]);
  });
});

describe("answering on the phone", () => {
  it("Yes shows at once; No takes the meeting off the River; Undo puts it back; the copy keeps his answer until Google has it", async () => {
    const lunch = ev("lunch", "12:00", "13:30", "Youth Pastor Lunch", { rsvp: "needsAction" });
    const walk = ev("walk", "14:00", "15:00", "Walkthrough", { rsvp: "needsAction" });
    await db.calendar.bulkPut([lunch, walk]);
    await fillCalendar(D);
    expect((await loadDay(D)).map((b) => b.title).sort()).toEqual(["Walkthrough", "Youth Pastor Lunch"]);

    await answer(lunch, "accepted");
    expect((await db.calendar.get(lunch.id))?.rsvp).toBe("accepted");
    const undo = await answer(walk, "declined");
    expect(await db.calendar.get(walk.id)).toBeUndefined();
    await fillCalendar(D);
    expect((await loadDay(D)).map((b) => b.title)).toEqual(["Youth Pastor Lunch"]);
    await undo();
    expect(await db.calendar.get(walk.id)).toBeTruthy();
    expect(saidNow().map((s) => s.answer)).toEqual(["accepted"]);

    // A fresh copy from Supabase (Google doesn't have his answer yet) still shows it.
    const copy = laySaid([{ ...lunch }, { ...walk }]);
    expect(copy.find((e) => e.id === lunch.id)?.rsvp).toBe("accepted");
  });
});

describe("drives to meetings somewhere else", () => {
  it("a drive sits right before the meeting (estimate + 5 min), follows it, and comes off when it's canceled", async () => {
    expect(driveFor({ start: "12:00", end: "13:30" }, 15)).toEqual({ start: "11:40", end: "12:00" });
    expect(driveFor({ start: "12:00", end: "13:30" }, null)).toBeNull();
    const lunch = ev("lunch", "12:00", "13:30", "Youth Pastor Lunch", { drive: 15, location: "The Heart | Coeur d'Alene Campus" });
    const here = ev("here", "14:00", "15:00", "Walkthrough");
    await db.calendar.bulkPut([lunch, here]);
    await fillCalendar(D);
    await placeDrives(D);
    const drive = async () => (await loadDay(D)).find((b) => b.source_type === "drive");
    expect(await drive()).toMatchObject({ title: "Drive · Youth Pastor Lunch", start: "11:40", end: "12:00" });
    expect((await loadDay(D)).filter((b) => b.source_type === "drive")).toHaveLength(1); // none for a meeting where he already is

    // The lunch moves to 1:00: the drive follows.
    await db.calendar.put({ ...lunch, start: "13:00", end: "14:00" });
    await fillCalendar(D); await placeDrives(D);
    expect(await drive()).toMatchObject({ start: "12:40", end: "13:00" });
    expect(await placeDrives(D)).toBe(0); // settled

    // Canceled: both come off.
    await db.calendar.delete(lunch.id);
    await fillCalendar(D); await placeDrives(D);
    expect(await drive()).toBeUndefined();
    // Back on: the same drive comes back.
    await db.calendar.put({ ...lunch, start: "13:00", end: "14:00" });
    await fillCalendar(D); await placeDrives(D);
    expect(await drive()).toMatchObject({ start: "12:40" });
  });
  it("a drive he changed himself stays put", async () => {
    const lunch = ev("lunch", "12:00", "13:30", "Youth Pastor Lunch", { drive: 15 });
    await db.calendar.bulkPut([lunch, ev("x", "16:00", "17:00", "Other")]);
    await fillCalendar(D); await placeDrives(D);
    const d = (await loadDay(D)).find((b) => b.source_type === "drive")!;
    await db.blocks.update(d.id, { start: "11:15" });
    await db.calendar.put({ ...lunch, drive: 25 });
    await placeDrives(D);
    expect((await loadDay(D)).find((b) => b.source_type === "drive")).toMatchObject({ start: "11:15" });
  });
});
