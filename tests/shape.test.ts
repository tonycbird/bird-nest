/* The day as an open hand (Dec 30): what's fixed, what's open, what each stretch is called, the words at the top, and where pieces sit. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ahead, dayLine, heroWords, layDay, nextFixed, placesFor, startIn, underFixed, type Shape } from "../src/lib/shape";
import type { RiverBlock } from "../src/lib/river";
import { minutes } from "../src/lib/time";
import { db } from "../src/lib/db";
import { fillWeek } from "../src/lib/week";
import { loadDay } from "../src/lib/river";

const D = "2026-12-30";
let n = 0;
const B = (title: string, start: string, end: string | null, x: Partial<RiverBlock> = {}) => ({ id: `${title}-${++n}`, day: D, start, end, kind: "life", icon: "calendar", title, status: "open", steps: [], doneCount: 0, created_at: `2026-12-29T00:00:0${n % 10}Z`, updated_at: "", deleted_at: null, done_at: null, ...x }) as RiverBlock;
const W = (key: string, title: string, start: string, end: string, x: Partial<RiverBlock> = {}) => B(title, start, end, { source_type: "week", source_id: `${D}|${key}`, icon: key.startsWith("drive") ? "drive" : "briefcase", ...x });
const wed = () => [W("drive-in", "Drive to work", "07:40", "08:00"), W("work", "Work", "08:00", "16:30"), W("drive-home", "Drive home", "16:30", "16:50"), W("family", "Home · Abby + baby", "17:00", "19:00")];
const at = (hm: string, bs: RiverBlock[] = wed(), wake = 360) => layDay(bs, { now: minutes(hm), wake });
const line = (s: Shape) => ahead(s).map((x) => `${x.from / 60 | 0}:${String(x.from % 60).padStart(2, "0")} ${x.name}`);
const hero = (hm: string, bs?: RiverBlock[], o = {}) => { const s = at(hm, bs), h = heroWords(s, { now: minutes(hm), ...o }); return `${h.kick} | ${h.title} | ${h.sub}`; };

describe("a Wednesday", () => {
  it("6:02 in the morning: open until he leaves for work; the rest of the day is three lines", () => {
    const s = at("06:02");
    expect(s.now).toMatchObject({ kind: "open", name: "Before work", from: 360, to: 460 });
    expect(line(s)).toEqual(["8:00 At work", "17:00 At home", "19:00 Tonight"]);
    expect(hero("06:02")).toBe("Good morning, Anthony. | Open until 7:40 | Then you leave for work.");
    expect(underFixed(s.spots.find((x) => x.name === "At work")!.b!, 460)).toBe("until 4:30 · leave by 7:40");
  });
  it("the drive, work, the drive home, home, the evening", () => {
    expect(hero("07:45")).toBe("Now | Drive to work | Work starts at 8.");
    expect(hero("09:00")).toBe("Now, until 4:30 | Work | ");
    expect(hero("16:35")).toBe("Now | Drive home | Home by 4:50.");
    expect(hero("16:52")).toBe("In 8 minutes | Home | Abby + baby");
    expect(hero("18:00")).toBe("Now, until 7 | Home | Abby + baby");
    expect(hero("19:30")).toBe("Good evening, Anthony. | The evening is open | ");
  });
  it("a meeting in the middle of home time: back home after, unless it runs past it", () => {
    const tj = (end: string) => [...wed(), B("Meeting with TJ", "18:30", end, { source_type: "calendar" })];
    expect(hero("18:40", tj("18:50"))).toBe("Now, until 6:50 | Meeting with TJ | Then back home, until 7.");
    expect(hero("18:40", tj("19:30"))).toBe("Now, until 7:30 | Meeting with TJ | ");
  });
  it("just before he has to go, it says so instead of “free for 3 minutes”", () => {
    expect(hero("07:30")).toBe("In 10 minutes | Leave for work | It starts at 8.");
    expect(hero("07:20")).toBe("Good morning, Anthony. | Open until 7:40 | Then you leave for work.");
  });
  it("before his day, and after it", () => {
    expect(hero("02:00")).toBe("Up late | Sleep well. | Your day starts at 6.");
    expect(at("04:40").now).toMatchObject({ name: "Before work", from: 280 }); // up early: the morning is already his
    expect(hero("22:30", undefined, { tomorrow: "Work starts at 8." })).toBe(" | Sleep well. | Work starts at 8.");
    expect(hero("20:00", undefined, { closed: true, tomorrow: "Work starts at 8." })).toBe("Day closed | Rest well. | Work starts at 8.");
  });
  it("coffee with TJ at 6:30, with its drive, is the next thing; the crumbs around it aren't offered", () => {
    const tj = [B("Drive · Meeting with TJ", "06:15", "06:30", { source_type: "drive", source_id: "tj", icon: "drive" }), B("Meeting with TJ", "06:30", "07:30", { source_type: "calendar", source_id: "tj" })];
    expect(hero("06:02", [...wed(), ...tj])).toBe("In 13 minutes | Leave for meeting with TJ | It starts at 6:30.");
    expect(line(at("06:02", [...wed(), ...tj]))).toEqual(["6:30 Meeting with TJ", "8:00 At work", "17:00 At home", "19:00 Tonight"]);
    expect(nextFixed(at("06:02", [...wed(), ...tj]), 362)).toMatchObject({ at: 390, leave: 375 });
  });
  it("the drive to work, moved up for a seven o'clock prayer: that's what he leaves for", () => {
    const day = [W("drive-in", "Drive to work", "06:40", "07:00"), ...wed().slice(1), B("Morning Prayer", "07:00", "08:00", { source_type: "calendar", source_id: "mp" })];
    expect(hero("06:05", day)).toBe("Good morning, Anthony. | Open until 6:40 | Then you leave for work.");
    expect(hero("06:32", day)).toBe("In 8 minutes | Leave for work | Morning Prayer starts at 7.");
    expect(at("06:05", day).now).toMatchObject({ name: "Before work" });
    expect(hero("06:45", day)).toBe("Now | Drive to work | Morning Prayer starts at 7.");
    const rows = ahead(at("06:05", day)).map((x) => `${x.name}${x.leave != null ? ` leave ${x.leave}` : ""}`); expect(rows).toEqual(["Morning Prayer leave 400", "At work", "At home", "Tonight"]);
  });
  it("staff chapel inside work: that's what's on, then back to work", () => {
    const day = [...wed(), B("Staff chapel", "10:00", "11:00", { source_type: "calendar", source_id: "c" })];
    expect(hero("10:10", day)).toBe("Now, until 11 | Staff chapel | Then back to work, until 4:30.");
    expect(at("09:00", day).now!.inside.map((i) => i.b.title)).toEqual(["Staff chapel"]);
    expect(hero("09:00", day)).toBe("Now, until 4:30 | Work | "); // chapel is the line right under it
  });
});

describe("morning or night", () => {
  const off = [W("dayoff", "Day off", "08:00", "17:00"), B("Meeting with TJ", "18:30", "19:30", { source_type: "calendar" })];
  it("at six in the morning, tonight's 6:30 says PM", () => {
    expect(hero("06:02", off)).toBe("Good morning, Anthony. | Open until 6:30 PM | Then meeting with TJ.");
    expect(hero("10:00", off)).toBe("Good morning, Anthony. | Open until 6:30 | Then meeting with TJ."); // half past six this morning is long gone
    expect(hero("07:00", [B("Camp day", "06:45", "19:15")])).toBe("Now, until 7:15 PM | Camp day | ");
  });
});

describe("other days", () => {
  it("a day off is open all day, in three easy stretches", () => {
    const off = [W("dayoff", "Day off", "08:00", "17:00")];
    expect(at("06:30", off).now?.name).toBe("This morning"); expect(line(at("06:30", off))).toEqual(["12:00 This afternoon", "17:00 Tonight"]);
    expect(hero("06:30", off)).toBe("Good morning, Anthony. | Your day is open | Day off.");
    expect(hero("13:00", off)).toBe("Right now | The rest of the day is open | Day off.");
  });
  it("Saturday, work at two: the morning, before work, then late", () => {
    const sat = [W("drive-in", "Drive to work", "13:40", "14:00"), W("work", "Work", "14:00", "20:00"), W("drive-home", "Drive home", "20:00", "20:20")];
    expect([at("06:10", sat).now!.name, ...line(at("06:10", sat))]).toEqual(["This morning", "12:00 Before work", "14:00 At work", "20:20 Tonight"]);
  });
  it("tomorrow, the night before: no “now”, plain names", () => {
    const s = layDay(wed(), { now: null, wake: 360 });
    expect(s.now).toBeNull(); expect(line(s)).toEqual(["6:00 Before work", "8:00 At work", "17:00 At home", "19:00 Evening"]);
    expect(dayLine(s)).toBe("Work starts at 8."); expect(dayLine(layDay([], { now: null, wake: 360 }))).toBe("Wide open.");
    expect(dayLine(layDay([W("dayoff", "Day off", "08:00", "17:00")], { now: null, wake: 360 }))).toBe("A day off.");
    expect(dayLine(layDay([W("dayoff", "Day off", "08:00", "17:00"), B("Coffee with TJ", "06:30", "07:30", { source_type: "calendar" })], { now: null, wake: 360 }))).toBe("It starts with Coffee with TJ at 6:30 AM.");
  });
  it("nothing at all on it", () => { expect(hero("06:30", [])).toBe("Good morning, Anthony. | Your day is open | "); expect(line(at("06:30", []))).toEqual(["12:00 This afternoon", "17:00 Tonight"]); });
});

describe("where the pieces sit", () => {
  const study = (x: Partial<RiverBlock> = {}) => W("study", "Study", "19:30", "20:15", { loose: "in", ...x });
  it("study tonight has no clock: it's in the evening, and it's never “now”", () => {
    const s = at("06:02", [...wed(), study()]); expect(s.spots.find((x) => x.name === "Tonight")!.loose.map((b) => b.title)).toEqual(["Study"]);
    expect(hero("19:40", [...wed(), study()])).toBe("Good evening, Anthony. | The evening is open | "); expect(at("19:40", [...wed(), study()]).now!.loose).toHaveLength(1);
  });
  it("one whose stretch went by is loose again, not late", () => {
    const devo = W("morning", "Devotional + prayer", "06:00", "06:20", { loose: "in" });
    expect(at("07:00", [...wed(), devo]).now!.loose).toHaveLength(1); expect(at("12:00", [...wed(), devo]).adrift.map((b) => b.title)).toEqual(["Devotional + prayer"]);
  });
  it("anytime means anytime", () => { expect(at("06:02", [...wed(), study({ loose: "any" })]).adrift).toHaveLength(1); });
  it("a call can go on the drive; other things can't", () => {
    expect(placesFor(at("06:02")).map((x) => x.name)).toEqual(["Before work", "At work", "At home", "Tonight"]);
    expect(placesFor(at("06:02"), true).map((x) => x.name)).toEqual(["Before work", "On the drive", "At work", "On the drive", "At home", "Tonight"]);
    const call = B("Call Dave", "07:40", "07:45", { source_type: "task", source_id: "t", loose: "in", icon: "call" });
    expect(ahead(at("06:02", [...wed(), call])).map((x) => x.name)).toEqual(["On the drive", "At work", "At home", "Tonight"]);
  });
  it("one after another, in the order he puts them", () => {
    const s = at("06:02"), tonight = s.spots.find((x) => x.name === "Tonight")!; expect(startIn(tonight, 362)).toBe("19:00"); expect(startIn(s.now!, 362)).toBe("06:05");
    expect(startIn({ ...tonight, loose: [study()] }, 362)).toBe("19:31");
  });
});

describe("only what's real lands by itself", () => {
  beforeEach(async () => { await db.delete(); await db.open(); });
  it("Wednesday: work, the drives, home. No gym, no study, no wind down, no 4:30", async () => {
    await fillWeek(D, null); expect((await loadDay(D)).map((b) => `${b.start} ${b.title}`)).toEqual(["07:40 Drive to work", "08:00 Work", "16:30 Drive home", "17:00 Home · Abby + baby"]);
  });
  it("Monday: a day off", async () => { await fillWeek("2027-01-04", null); expect((await loadDay("2027-01-04")).map((b) => b.title)).toEqual(["Day off"]); });
});

describe("when he has to move", () => {
  it("a huddle just before work, and the drive moved ahead of it: the door comes first", () => {
    const B = (id: string, start: string, end: string, x: object) => ({ id, day: "2026-12-30", start, end, kind: "head", icon: "x", title: id, status: "open", steps: [], doneCount: 0, created_at: "", updated_at: "", deleted_at: null, done_at: null, source_type: "week", ...x }) as never;
    const s = layDay([B("Drive to work", "07:30", "07:50", { icon: "drive", source_id: "2026-12-30|drive-in" }), B("Expense huddle", "07:50", "08:30", { source_type: "calendar", source_id: "h" }), B("Work", "08:00", "16:30", { source_id: "2026-12-30|work" })], { now: 6 * 60, wake: 360 });
    const h = heroWords(s, { now: 6 * 60 }); expect([h.title, h.sub]).toEqual(["Open until 7:30", "Then you leave for work."]);
  });
});
