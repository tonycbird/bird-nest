/* The bird: where he is, what he wears, what he says; the nest; his records. */
import { describe, expect, it } from "vitest";
import { chatter, nextTreasure, sceneOf, TREASURES, treasureAt, treasuresOf, twigsOf, type BirdDay, type Chat } from "../src/lib/birdlife";
import { monthGrid } from "../src/lib/days";
import { recordsOf } from "../src/lib/records";
import type { Task } from "../src/head/types";

const wx = (temp: number, code: number) => ({ hi: temp, code, hours: Array.from({ length: 24 }, (_, h) => ({ h, temp, code, rain: 0, snow: 0 })) });
const D = (x: Partial<BirdDay> = {}): BirdDay => ({ nowMin: 10 * 60, from: 270, to: 1260, key: "work", closed: false, dayoff: false, dateDay: false, party: false, wx: wx(55, 1), ...x });

describe("his day on the wire", () => {
  it("walks from the start of the day to the nest", () => {
    expect(sceneOf(D({ nowMin: 270 })).at).toBe(0); expect(sceneOf(D({ nowMin: 765 })).at).toBeCloseTo(0.5); expect(sceneOf(D({ nowMin: 1259 })).at).toBeGreaterThan(0.99);
    expect(sceneOf(D({ nowMin: 1300 }))).toMatchObject({ asleep: true, nested: true, wear: "cap" }); expect(sceneOf(D({ nowMin: 200 })).asleep).toBe(true);
    expect(sceneOf(D({ nowMin: 1200, closed: true }))).toMatchObject({ nested: true, asleep: false });
  });
  it("dressed for what's on, then for the weather", () => {
    expect(sceneOf(D({ key: "handyman" })).wear).toBe("hat"); expect(sceneOf(D({ key: "study", wx: wx(20, 73) })).wear).toBe("specs");
    expect(sceneOf(D({ wx: wx(20, 1) })).wear).toBe("scarf"); expect(sceneOf(D({ wx: wx(34, 73) })).wear).toBe("scarf"); expect(sceneOf(D({ wx: wx(50, 63) })).wear).toBe("leaf");
    expect(sceneOf(D({ wx: wx(92, 0) })).wear).toBe("shades"); expect(sceneOf(D({ wx: null })).wear).toBeNull(); expect(sceneOf(D({ party: true, key: "handyman" })).wear).toBe("party");
  });
  it("the family lands when he's home, and on a day off; just the two of them on Date day", () => {
    expect(sceneOf(D({ key: "family" })).family).toBe(true); expect(sceneOf(D({ dayoff: true, key: null })).family).toBe(true); expect(sceneOf(D()).family).toBe(false);
    expect(sceneOf(D({ key: "handyman", dateDay: true })).wear).toBeNull(); // the hard hat stays home on date day
    expect(sceneOf(D({ key: "family", dateDay: true }))).toMatchObject({ family: false, date: true }); expect(sceneOf(D({ nowMin: 1300, key: "family" })).family).toBe(false);
  });
});
describe("the nest", () => {
  const days = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`2026-12-${20 + i}`, { close: true }]));
  it("a twig per closed day; things brought home along the way", () => {
    expect(twigsOf({ ...days, "2026-12-01": { open: true } })).toBe(7); expect(treasuresOf(7).map((t) => t.key)).toEqual(["leaf", "feather"]); expect(nextTreasure(7)?.at).toBe(14); expect(treasureAt(7)?.key).toBe("feather"); expect(treasureAt(8)).toBeNull(); expect(nextTreasure(400)).toBeNull();
    expect([...TREASURES].sort((a, b) => a.at - b.at)).toEqual(TREASURES);
  });
  it("a month in rows of seven", () => { const g = monthGrid("2026-12"); expect(g.length % 7).toBe(0); expect(g.slice(0, 3)).toEqual([null, null, "2026-12-01"]); expect(g.filter(Boolean)).toHaveLength(31); expect(monthGrid("2028-02").filter(Boolean)).toHaveLength(29); });
});
it("records: ever, this month, biggest day; shopping doesn't count", () => {
  const t = (day: string, x = {}) => ({ status: "done", doneAt: new Date(day + "T15:00:00").getTime(), grocery: null, ...x }) as Task;
  expect(recordsOf([t("2026-12-01"), t("2026-12-01"), t("2026-11-30"), t("2026-12-02", { grocery: { cat: "x", store: null } }), { status: "open" } as Task], "2026-12")).toEqual({ total: 3, month: 2, best: { n: 2, day: "2026-12-01" } });
});
describe("what he says", () => {
  const C = (x: Partial<Chat> = {}, s: Partial<BirdDay> = {}): Chat => ({ scene: sceneOf(D(s)), name: "Pip", key: s.key ?? "work", left: 2, done: 0, one: null, oneDone: false, closed: false, next: null, twigs: 4, hour: 10, party: null, ...x });
  it("true things first", () => {
    expect(chatter(C({ name: "" }))[0]).toMatch(/don't have a name/); expect(chatter(C({}, { key: "handyman" }))[0]).toMatch(/Hard hat/); expect(chatter(C({ one: "Fix the gate" }))).toContain("Your one thing: Fix the gate");
    expect(chatter(C({ closed: true, twigs: 9 }))[0]).toBe("Day closed. Twig 9 is in."); expect(chatter(C({ twigs: 6 }))).toContain("One more closed day and I get to bring something home."); expect(chatter(C({}, { nowMin: 1300 }))[0]).toMatch(/^Zzz/);
  });
  it("whatever the day, he always has words, short ones, none of them a scolding", () => {
    for (const key of ["work", "handyman", "family", "study", null]) for (const left of [0, 1, 2, 9]) for (const closed of [true, false]) for (const nowMin of [100, 600, 1300]) for (const w of [wx(10, 73), wx(95, 0), wx(50, 63), null])
      for (const l of chatter(C({ left, closed, done: left, one: "x", oneDone: closed }, { key, closed, nowMin, wx: w }))) { expect(l.length).toBeLessThan(80); expect(l).not.toMatch(/undefined|null|should have|failed|missed|behind|lazy|late/i); }
  });
});
