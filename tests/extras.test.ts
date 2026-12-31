/* Extras wait for a yes (Dec 30): "I haven't worked out since we started this… allowing the fluff to be accepted the night before". */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { addMine, autoDays, BUILT_IN, dropExtra, loadExtras, offers, removeMine, resting, setAuto, setRest, startAsking, takeExtra, tickExtra, TRY_DAYS } from "../src/lib/extras";
import { fillWeek, keepEvery, loadWeek, weekKeyOf } from "../src/lib/week";
import { addBlock, completeBlock, loadDay } from "../src/lib/river";
import { addDays } from "../src/lib/time";

const T = "2026-12-30", TOM = "2026-12-31"; // a Wednesday, and the day after
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => "2026-12-30", nowHHMM: () => "20:00" }));
beforeEach(async () => { await Promise.all([db.blocks.clear(), db.steps.clear(), db.settings.clear(), db.tasks.clear()]); });
const on = async (d: string) => (await loadDay(d)).filter((b) => b.status === "open").map((b) => `${b.loose ?? b.start} ${b.title}`);
const front = async (d = TOM, now: number | null = null, today = T) => (await offers(d, "06:00", now, today)).front.map((o) => o.title);
const more = async (d = TOM) => (await offers(d, "06:00", null, T)).more.map((o) => o.title);

describe("what's offered", () => {
  it("the devotional and study ask; the gym and winding down wait under the dots until he wants them", async () => {
    expect(await front()).toEqual(["Devotional", "Study"]); expect(await more()).toEqual(["Gym", "Wind down"]);
  });
  it("one he never picks stops asking after two weeks; a yes starts it over", async () => {
    await startAsking(T); expect(await front(TOM, null, addDays(T, TRY_DAYS))).toEqual(["Devotional", "Study"]);
    expect(await front(addDays(T, 16), null, addDays(T, TRY_DAYS + 1))).toEqual([]);
    await takeExtra(addDays(T, 16), "study", "06:00"); expect(resting(await loadExtras(), "study", addDays(T, 20))).toBe(false); expect(resting(await loadExtras(), "morning", addDays(T, 20))).toBe(true);
  });
  it("a gym he's said yes to asks from then on, first in line", async () => {
    await takeExtra(T, "gym", "06:00"); expect(await front()).toEqual(["Gym", "Devotional", "Study"]);
  });
  it("too late today isn't offered: no morning at noon, nothing at 9 PM", async () => {
    expect(await front(T, 12 * 60)).toEqual(["Study"]); expect(await front(T, 21 * 60 + 5)).toEqual([]);
  });
  it("his word on it wins either way", async () => {
    await setRest("study", true, T); expect(await front()).toEqual(["Devotional"]); const undo = await setRest("gym", false, T); expect(await front()).toContain("Gym"); await undo(); expect(await front()).not.toContain("Gym");
  });
});

describe("a yes", () => {
  it("lands in its stretch with no clock; Undo takes it back, and what it remembered too", async () => {
    const r = (await takeExtra(TOM, "study", "06:00"))!; expect(await on(TOM)).toEqual(["in Study"]);
    const b = (await loadDay(TOM))[0]; expect([b.start, b.end, weekKeyOf(b)]).toEqual(["19:30", "20:15", "study"]);
    await r.undo(); expect(await on(TOM)).toEqual([]); expect((await loadExtras()).s.study?.last).toBeUndefined();
  });
  it("the devotional goes to when his day starts, whatever time that is", async () => {
    await takeExtra(TOM, "morning", "05:15"); expect((await loadDay(TOM))[0]).toMatchObject({ title: "Devotional", start: "05:15", end: "05:35", loose: "in" });
  });
  it("with a time of its own, it has a clock", async () => { await takeExtra(TOM, "gym", "06:00", { at: "18:00", loose: null }); expect(await on(TOM)).toEqual(["18:00 Gym"]); });
  it("off and on again is one line, never two; and it's open again, not done", async () => {
    await takeExtra(TOM, "study", "06:00"); await completeBlock((await loadDay(TOM))[0].id); await dropExtra(TOM, "study"); expect(await on(TOM)).toEqual([]);
    await takeExtra(TOM, "study", "06:00"); expect(await on(TOM)).toEqual(["in Study"]); expect((await db.blocks.where("day").equals(TOM).toArray()).length).toBe(1);
  });
  it("ticked in the Morning, its line on the day is done; un-ticked, it's back", async () => {
    await takeExtra(T, "morning", "06:00"); await tickExtra(T, "morning", true); expect((await loadDay(T))[0].status).toBe("done");
    await tickExtra(T, "morning", false); expect((await loadDay(T))[0].status).toBe("open"); await tickExtra(TOM, "morning", true); expect(await loadDay(TOM)).toEqual([]); // not on that day: nothing to tick
  });
});

describe("without asking, on the days he says", () => {
  it("every Wednesday: it lands by itself there, and nowhere else", async () => {
    const undo = await setAuto("study", 3, true, "06:00"); expect(autoDays(await loadWeek(), "study")).toEqual([false, false, false, true, false, false, false]);
    await fillWeek(T, null); await fillWeek(TOM, null); expect((await on(T)).at(-1)).toBe("in Study"); expect((await on(TOM)).some((x) => /Study/.test(x))).toBe(false);
    await undo(); expect(autoDays(await loadWeek(), "study").some(Boolean)).toBe(false);
  });
  it("at a time, when he gave one", async () => { await setAuto("study", 4, true, "06:00", "20:00"); await fillWeek(TOM, null); expect(await on(TOM)).toContain("20:00 Study"); });
  it("“Every Wednesday” from its own menu does the same", async () => {
    await takeExtra(T, "study", "06:00"); await keepEvery((await loadDay(T))[0], [], T); expect(autoDays(await loadWeek(), "study")[3]).toBe(true);
  });
  it("one he takes off a day stays off that day", async () => { await setAuto("study", 3, true, "06:00"); await fillWeek(T, null); await dropExtra(T, "study"); await fillWeek(T, null); expect((await on(T)).some((x) => /Study/.test(x))).toBe(false); });
});

describe("one of his own", () => {
  it("offered with the rest, taken like the rest, and gone when he removes it", async () => {
    const { key } = await addMine("  walk with abby ", "evening"); expect(await front()).toContain("Walk with abby");
    await takeExtra(TOM, key, "06:00"); expect((await loadDay(TOM))[0]).toMatchObject({ title: "Walk with abby", loose: "in" }); expect(weekKeyOf((await loadDay(TOM))[0])).toBe(key);
    await setAuto(key, 5, true, "06:00"); const undo = await removeMine(key); expect(await front(addDays(T, 5))).not.toContain("Walk with abby"); expect(autoDays(await loadWeek(), key).some(Boolean)).toBe(false); await undo(); expect(autoDays(await loadWeek(), key)[5]).toBe(true);
  });
  it("the built-in ones have no emoji and no two alike", () => { expect(new Set(BUILT_IN.map((e) => e.key)).size).toBe(4); for (const e of BUILT_IN) expect(e.title).toMatch(/^[A-Za-z ]+$/); });
});

describe("the day opens up, once (what the version before had laid out)", () => {
  const K = (d: string, key: string, title: string, start: string, x: object = {}) => addBlock({ day: d, start, end: start.replace(/\d\d$/, "59"), kind: "head", icon: "x", title, steps: [], source_type: "week", source_id: `${d}|${key}`, ...x });
  const store = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  beforeEach(() => store.clear());
  it("the gym, the 4:30 morning, study, shutdown and winding down come off; work, home and what he made or ticked stay", async () => {
    await db.settings.put({ key: "day", value: { workout: true, calendars: ["x"] }, updated_at: "" } as never);
    for (const [k, t, s] of [["morning", "Morning", "04:30"], ["gym", "Drive to the gym", "05:10"], ["work", "Work", "08:00"], ["family", "Home", "17:00"], ["study", "Study", "19:30"], ["shutdown", "Close the day", "19:00"], ["wind", "Wind down", "20:30"]]) await K(T, k, t, s);
    await addBlock({ day: T, start: "05:30", end: "06:00", kind: "body", icon: "lift", title: "Legs", steps: [], source_type: "workout", source_id: `${T}|main` });
    await addBlock({ day: T, start: "12:00", end: "12:30", kind: "life", title: "Lunch walk", steps: [] });
    await K(TOM, "study", "Study", "19:30"); await completeBlock((await loadDay(TOM))[0].id);
    const { openHandOnce } = await import("../src/lib/cleanup"); expect(await openHandOnce()).toBe(6);
    expect((await on(T)).sort()).toEqual(["08:00 Work", "12:00 Lunch walk", "17:00 Home"]); expect((await loadDay(TOM))[0].status).toBe("done");
    expect(((await db.settings.get("day"))!.value as { workout: boolean; calendars: string[] })).toEqual({ workout: false, calendars: ["x"] });
    expect(await openHandOnce()).toBe(0); // once
  });
  it("one it took off comes back when he says yes to it", async () => {
    await K(T, "study", "Study", "19:30"); const { openHandOnce } = await import("../src/lib/cleanup"); await openHandOnce(); expect(await on(T)).toEqual([]);
    await takeExtra(T, "study", "06:00"); expect(await on(T)).toEqual(["in Study"]); expect((await db.blocks.toArray()).length).toBe(1);
  });
});

describe("every Thursday, and back", () => {
  it("tomorrow's a Thursday: it lands there; turned off again, it goes, unless he'd picked it for that day himself", async () => {
    await fillWeek(TOM, null); const undo = await setAuto("study", 4, true, "06:00"); await fillWeek(TOM, null); expect(await on(TOM)).toContain("in Study"); await undo(); expect(await on(TOM)).not.toContain("in Study");
    await takeExtra(TOM, "study", "06:00"); const u2 = await setAuto("study", 4, true, "06:00"); await fillWeek(TOM, null); await u2(); expect(await on(TOM)).toContain("in Study");
  });
  it("taken off tomorrow a minute ago, then “every Thursday”: his newer word wins", async () => {
    await fillWeek(TOM, null); await takeExtra(TOM, "study", "06:00"); await dropExtra(TOM, "study"); await setAuto("study", 4, true, "06:00"); await fillWeek(TOM, null); expect((await on(TOM)).filter((x) => /Study/.test(x))).toEqual(["in Study"]);
  });
});
