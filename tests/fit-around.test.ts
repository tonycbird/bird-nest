import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { planFit, fitAround, type FitBlock } from "../src/lib/fit-around";
import { db } from "../src/lib/db";
import { addBlock, loadDay } from "../src/lib/river";
import { fillCalendar } from "../src/lib/autofill";

const D = "2026-12-10";
let n = 0;
const T = "2026-12-09T10:00:00.000Z";
function wk(key: string, start: string, end: string, extra: Partial<FitBlock> = {}): FitBlock {
  return { id: key + ++n, start, end, status: "open", source_type: "week", source_id: `${D}|${key}`, deleted_at: null, created_at: T, updated_at: T, title: key, ...extra };
}
const meet = (start: string, end: string, title = "Meeting"): FitBlock =>
  ({ id: "m" + ++n, start, end, status: "open", source_type: "calendar", source_id: "g|" + D, deleted_at: null, created_at: T, updated_at: T, title });
const lift = (start: string, end: string): FitBlock =>
  ({ id: "w" + ++n, start, end, status: "open", source_type: "workout", source_id: `${D}|main`, deleted_at: null, created_at: T, updated_at: T, title: "Lift" });
const thursday = () => [
  wk("morning", "04:30", "05:30"), wk("gym", "05:40", "06:00"), lift("06:00", "07:00"),
  wk("drive-in", "07:30", "08:00"), wk("work", "08:00", "16:30"), wk("drive-home", "16:30", "17:00"),
  wk("family", "17:00", "19:00"), wk("shutdown", "19:00", "19:15"), wk("study", "19:30", "20:15"), wk("wind", "20:30", "21:00"),
];
const by = (cs: ReturnType<typeof planFit>, unit: string) => cs.filter((c) => c.unit === unit);

describe("Nest moves his routine around meetings", () => {
  it("leaves the day alone when nothing clashes (meetings during work are normal)", () => {
    expect(planFit([...thursday(), meet("09:00", "10:00"), meet("12:00", "13:30")], null)).toEqual([]);
  });

  it("moves study after an evening meeting, before wind-down if it fits", () => {
    const day = thursday().map((b) => (b.title === "wind" ? { ...b, start: "21:15", end: "21:45" } : b));
    const cs = planFit([...day, meet("19:15", "20:30", "Security huddle")], null);
    expect(by(cs, "study")).toMatchObject([{ start: "20:30", end: "21:15", around: "Security huddle", back: false, shift: { start: "19:30", end: "20:15", sig: "20:30|21:15" } }]);
  });

  it("leaves study where it is when there's no room that evening", () => {
    expect(by(planFit([...thursday(), meet("19:15", "20:30")], null), "study")).toEqual([]);
  });

  it("the drive in ends right as an early meeting starts", () => {
    expect(by(planFit([...thursday(), meet("07:45", "08:30")], null), "drive-in")).toMatchObject([{ start: "07:15", end: "07:45" }]);
  });

  it("the drive home leaves right after a late meeting, into family time", () => {
    expect(by(planFit([...thursday(), meet("16:00", "17:15")], null), "drive-home")).toMatchObject([{ start: "17:15", end: "17:45" }]);
  });

  it("the gym moves as one piece (drive + workout), never into work hours", () => {
    const cs = planFit([...thursday(), meet("06:30", "07:00", "Early call")], null);
    const gym = by(cs, "gym");
    // 80 minutes don't fit before the drive in or during work: it stays.
    expect(gym).toEqual([]);
    const off = thursday().filter((b) => !["work", "drive-in", "drive-home"].includes(b.title)).concat([wk("dayoff", "08:00", "17:00")]);
    const moved = by(planFit([...off, meet("05:30", "06:30", "Prayer")], null), "gym");
    expect(moved.map((c) => [c.start, c.end])).toEqual([["06:30", "06:50"], ["06:50", "07:50"]]);
  });

  it("doesn't move a block he changed, started, or that's about to start", () => {
    const edited = thursday().map((b) => (b.title === "study" ? { ...b, updated_at: "2026-12-09T11:00:00.000Z" } : b));
    const day = (x: FitBlock[]) => x.map((b) => (b.title === "wind" ? { ...b, start: "21:15", end: "21:45" } : b));
    expect(by(planFit([...day(edited), meet("19:15", "20:30")], null), "study")).toEqual([]);
    const started = thursday().map((b) => (b.title === "study" ? { ...b, started: true } : b));
    expect(by(planFit([...day(started), meet("19:15", "20:30")], null), "study")).toEqual([]);
    expect(by(planFit([...day(thursday()), meet("19:15", "20:30")], 19 * 60 + 28), "study")).toEqual([]);
  });

  it("goes back to its own time when the meeting goes away, unless he moved it since", () => {
    const moved = thursday().map((b) => (b.title === "study" ? { ...b, start: "20:30", end: "21:15", shift: { start: "19:30", end: "20:15", sig: "20:30|21:15", for: "Security huddle" } } : b))
      .map((b) => (b.title === "wind" ? { ...b, start: "21:15", end: "21:45" } : b));
    expect(by(planFit(moved, null), "study")).toMatchObject([{ start: "19:30", end: "20:15", back: true, shift: { sig: "19:30|20:15" } }]);
    // Still a meeting on its own time: stays moved.
    expect(by(planFit([...moved, meet("19:15", "20:30")], null), "study")).toEqual([]);
    // He moved it himself after Nest did: Nest leaves it.
    const his = moved.map((b) => (b.title === "study" ? { ...b, start: "18:00", end: "18:45" } : b));
    expect(by(planFit(his, null), "study")).toEqual([]);
  });

  it("a block Nest moved can move again when the meeting moves (and remembers its own time)", () => {
    const moved = thursday().map((b) => (b.title === "study" ? { ...b, start: "20:30", end: "21:15", shift: { start: "19:30", end: "20:15", sig: "20:30|21:15" } } : b))
      .map((b) => (b.title === "wind" ? { ...b, start: "22:00", end: "22:30" } : b));
    const cs = by(planFit([...moved, meet("19:15", "21:00")], null), "study");
    expect(cs).toMatchObject([{ start: "21:00", end: "21:45", shift: { start: "19:30", end: "20:15" } }]);
  });
});

describe("on the phone: a meeting lands, the drive steps aside; it's canceled, the drive goes back", () => {
  beforeEach(async () => { await db.delete(); await db.open(); });
  it("follows the calendar all the way", async () => {
    const F = "2099-01-07";
    await addBlock({ day: F, start: "07:30", end: "08:00", kind: "life", icon: "drive", title: "Drive to work", steps: [], source_type: "week", source_id: `${F}|drive-in` });
    await addBlock({ day: F, start: "08:00", end: "16:30", kind: "head", icon: "briefcase", title: "Work", steps: [], source_type: "week", source_id: `${F}|work` });
    const huddle = { id: "huddle|" + F, day: F, start: "07:45", end: "08:30", title: "Expense huddle", all_day: false, calendar: "anthony@theheart.online" };
    const lunch = { id: "lunch|" + F, day: F, start: "12:00", end: "13:00", title: "Staff Lunch", all_day: false, calendar: "anthony@theheart.online" };
    await db.calendar.bulkPut([huddle, lunch]);
    await fillCalendar(F);
    expect(await fitAround(F)).toBe(1);
    const drive = async () => (await loadDay(F)).find((b) => b.title === "Drive to work")!;
    expect(await drive()).toMatchObject({ start: "07:15", end: "07:45", shift: { start: "07:30", for: "Expense huddle" } });
    expect(await fitAround(F)).toBe(0); // settled

    // Canceled: the meeting comes off the River, the drive goes back to 7:30.
    await db.calendar.delete(huddle.id);
    await fillCalendar(F);
    expect((await loadDay(F)).some((b) => b.title === "Expense huddle")).toBe(false);
    expect(await fitAround(F)).toBe(1);
    expect(await drive()).toMatchObject({ start: "07:30", end: "08:00" });

    // Back on: the same block returns, and the drive steps aside again.
    await db.calendar.put(huddle);
    await fillCalendar(F);
    expect((await loadDay(F)).filter((b) => b.title === "Expense huddle")).toHaveLength(1);
    expect(await fitAround(F)).toBe(1);
    expect(await drive()).toMatchObject({ start: "07:15" });
  });

  it("a meeting he changed himself stays when it leaves the calendar; nothing comes off with no calendar copy at all", async () => {
    const F = "2099-01-08";
    const ev = { id: "x|" + F, day: F, start: "10:00", end: "11:00", title: "Walkthrough", all_day: false, calendar: "anthony@theheart.online" };
    const other = { id: "y|" + F, day: F, start: "13:00", end: "14:00", title: "Call", all_day: false, calendar: "anthony@theheart.online" };
    await db.calendar.bulkPut([ev, other]);
    await fillCalendar(F);
    const b = (await loadDay(F)).find((x) => x.title === "Walkthrough")!;
    await db.blocks.update(b.id, { start: "10:15" }); // he moved it
    await db.calendar.delete(ev.id);
    await fillCalendar(F);
    expect((await loadDay(F)).some((x) => x.title === "Walkthrough")).toBe(true);
    await db.calendar.clear();
    await fillCalendar(F);
    expect((await loadDay(F)).some((x) => x.title === "Call")).toBe(true);
  });
});
