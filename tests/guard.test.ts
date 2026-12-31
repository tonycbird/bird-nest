/* Protected time (Dec 29): family, his morning with God, his day off with work, and what he asks Perch to keep. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { guardFor, guardsOn, hit, keepSaid, keepWords, otherTimes, overShort, overWords } from "../src/lib/guard";
import { addBlock } from "../src/lib/river";
import { layAdds } from "../src/lib/adds";
import { setAuto } from "../src/lib/extras";
import { isHold } from "../src/lib/headsup";
import { understand } from "../src/lib/talk-words";

const T = "2026-12-29"; // Tuesday
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => "2026-12-29", nowHHMM: () => "10:00" }));
const plan = (title: string, day: string, start: string, end: string) => ({ title, day, start, end, place: null, who: null });
beforeEach(async () => { await Promise.all([db.blocks.clear(), db.calendar.clear(), db.settings.clear()]); });

describe("what's protected", () => {
  it("from his usual week, before the day is laid out", async () => {
    expect((await guardsOn("2026-12-31")).map((g) => [g.kind, g.s, g.e])).toEqual([["family", 1020, 1140]]);
    expect((await guardsOn("2027-01-04")).map((g) => g.kind)).toEqual(["rest"]); // Monday
  });
  it("his morning with God, on the days he's given it a time (Dec 30: until then the morning is open)", async () => {
    expect(await guardFor(plan("Breakfast with Seth", "2026-12-30", "06:00", "07:00"))).toBeNull();
    await setAuto("morning", 3, true, "06:00", "06:00"); // Wednesdays at six
    expect((await guardFor(plan("Breakfast with Seth", "2026-12-30", "06:00", "07:00")))?.kind).toBe("morning");
  });
  it("dinner with the Harpers lands on Abby and the baby", async () => {
    const g = await guardFor(plan("Dinner with the Harpers", "2026-12-31", "18:00", "20:00")); expect(g?.kind).toBe("family");
    expect(overWords(g!)).toBe("over time with Abby and the baby, 5 to 7 PM"); expect(overShort(g!)).toBe("over family time");
  });
  it("with Abby or the baby is what it's for; work on a day off is not what that's for", async () => {
    expect(await guardFor(plan("Dinner with Abby", "2026-12-31", "17:30", "19:00"))).toBeNull(); expect(await guardFor(plan("Pediatrician", "2026-12-31", "17:00", "18:00"))).toBeNull();
    expect(await guardFor(plan("Coffee with Marty", "2027-01-04", "10:00", "11:00"))).toBeNull(); expect(overWords((await guardFor(plan("Staff meeting", "2027-01-04", "10:00", "11:00")))!)).toBe("on your day off");
  });
  it("a few minutes over the edge is fine; no time yet is fine", async () => {
    expect(await guardFor(plan("Quote with Dave", "2026-12-31", "16:00", "17:10"))).toBeNull(); expect(await guardFor({ title: "x", day: "2026-12-31", start: null, end: null })).toBeNull();
    expect(hit([{ kind: "family", title: "Home", s: 1020, e: 1140 }], 1005, 1035, "Call with Dave")?.kind).toBe("family");
  });
  it("what he kept counts, and what he skipped doesn't", async () => {
    await addBlock({ day: "2027-01-01", start: "17:00", end: "21:00", kind: "life", title: "Time with Abby", steps: [], source_type: null, source_id: "keep:1" });
    const g = await guardFor(plan("Game night", "2027-01-01", "19:30", "21:00")); expect(g?.kind).toBe("kept"); expect(overWords(g!)).toBe("over time with Abby, 5 to 9 PM");
  });
});

describe("another time", () => {
  it("three open ones, nearest first; never on family, work or a meeting", async () => {
    await db.calendar.put({ id: "m|2026-12-31", day: "2026-12-31", start: "19:00", end: "20:30", title: "Elders", all_day: false, calendar: "x", rsvp: "accepted", location: null, drive: null } as never);
    const s = await otherTimes(plan("Dinner with the Harpers", "2026-12-31", "18:00", "20:00"), T, 600); expect(s).toHaveLength(3);
    expect(s[0]).toEqual({ day: "2027-01-01", start: "19:00", end: "21:00" }); // Thursday 7 is the elders; Friday's family time ends at 7
    for (const x of s) expect(await guardFor(plan("Dinner with the Harpers", x.day, x.start, x.end))).toBeNull();
  });
  it("lunch stays lunch, and today's past is past", async () => {
    for (const x of await otherTimes(plan("Lunch with Dave", T, "12:00", "13:00"), T, 11 * 60)) { expect(x.start >= "11:00" && x.start <= "13:30").toBe(true); if (x.day === T) expect(x.start >= "11:30").toBe(true); }
  });
});

describe("keep it free", () => {
  const k = (s: string) => { const x = keepSaid(s, T); return x && [x.title, x.day, x.start, x.end]; };
  it("the ways he'd say it", () => {
    expect(k("block off Friday night for Abby")).toEqual(["Time with Abby", "2027-01-01", "17:00", "21:00"]); expect(k("hold Friday 5 to 8 for family")).toEqual(["Family time", "2027-01-01", "17:00", "20:00"]);
    expect(k("keep Saturday free")).toEqual(["Kept free", "2027-01-02", "08:00", "21:00"]); expect(k("reserve Sunday afternoon for rest")).toEqual(["Rest", "2027-01-03", "12:00", "17:00"]); expect(k("block Saturday")).toEqual(["Kept free", "2027-01-02", "08:00", "21:00"]);
    expect(k("block out Thursday 9 to 11")).toEqual(["Kept free", "2026-12-31", "09:00", "11:00"]); expect(k("protect Thursday 11am-1pm")).toEqual(["Kept free", "2026-12-31", "11:00", "13:00"]);
    expect(keepWords(keepSaid("block off Friday night for Abby", T)!, T)).toBe("Friday 5 to 9 PM");
  });
  it("not a time to keep", () => {
    for (const s of ["save Friday's receipts", "hold the door Friday", "keep an eye on the boiler Friday", "protect the floors Friday", "save the date Friday", "keep Friday at 3 for Dave", "hold off on the paint until Friday", "can you keep Friday free?"]) expect(keepSaid(s, T), s).toBeNull();
    expect(understand("block 2 hours Friday for the paper", { today: T }).k).toBe("blocktime"); expect(understand("block off Friday night for Abby", { today: T }).k).toBe("keep");
  });
});
it("Perch's own holds on Google are not meetings", () => { expect(isHold({ title: "Family time · held" })).toBe(true); expect(isHold({ title: "Meeting held Friday" })).toBe(false); expect(layAdds([], "x")).toEqual([]); });
