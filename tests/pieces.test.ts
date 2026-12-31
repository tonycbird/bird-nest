/* The pieces of a day (Dec 30): "treat my day like an open hand with opportunity, and the pieces all spread around." */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import * as C from "../src/head/core/clearhead.js";
import * as H from "../src/head/store";
import type { Task } from "../src/head/types";
import { fillWeek } from "../src/lib/week";
import { addBlock, loadDay } from "../src/lib/river";
import { layDay, type Spot } from "../src/lib/shape";
import { handOf, layOutDay, loosen, notToday, placePiece, spotForTod, timeIt, toDay, type Piece } from "../src/lib/pieces";
import { takeExtra } from "../src/lib/extras";
import { landing } from "../src/ui/pickup";

const T = "2026-12-30", TOM = "2026-12-31"; let at = "06:02"; // Wednesday, work 8 to 4:30
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => "2026-12-30", nowHHMM: () => at }));
beforeEach(async () => { at = "06:02"; C.setNow(new Date(2026, 11, 30, 6, 2)); await Promise.all([db.blocks.clear(), db.steps.clear(), db.settings.clear(), db.tasks.clear()]); await fillWeek(T, null); await fillWeek(TOM, null); });
const min = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3);
const see = async (day = T, extra: object = {}) => { const blocks = await loadDay(day), now = day === T ? min(at) : null, shape = layDay(blocks, { now, wake: 360 }); return { shape, blocks, now, hand: handOf({ data: await H.loadData(), day, today: T, nowMin: min(at), blocks, shape, ...extra }) }; };
const add = (title: string, f: Partial<Task> = {}) => H.createTask({ title, when: T, ...f });
/** Everything on the day, by where it sits: "Before work: a, b". */
const lay = async (day = T, extra: object = {}) => { const { shape, hand } = await see(day, extra), out: Record<string, string[]> = {}; if (hand.any.length) out.Anytime = hand.any.map((p) => p.title); for (const [id, ps] of hand.at) out[shape.spots.find((s) => s.id === id)!.name] = ps.map((p) => p.title); return out; };
const sorted = (x: Record<string, string[]>) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, [...v].sort()])); // made in the same instant: their order is anyone's guess
const piece = async (title: string, day = T): Promise<Piece> => { const { hand } = await see(day); return [...hand.any, ...[...hand.at.values()].flat()].find((p) => p.title === title)!; };
const spot = async (name: string, day = T): Promise<{ s: Spot; now: number | null }> => { const { shape, now } = await see(day); return { s: shape.spots.find((x) => x.name === name)!, now }; };
const put = async (title: string, name: string, day = T) => { const { s, now } = await spot(name, day); return placePiece(await piece(title, day), day, s, now); };
const task = async (t: Task) => (await db.tasks.get(t.id))!;

describe("what's loose today", () => {
  it("today's things, late ones, what's due, and the inbox; the pressing ones first", async () => {
    await add("Mop"); await add("Update BambooHR", { when: null, due: "2026-12-19" }); await add("Get ready for prayer", { when: null, due: TOM }); await add("Order filters", { important: true }); await add("Something I thought of", { when: null });
    expect(await lay()).toEqual({ Anytime: ["Order filters", "Update BambooHR", "Get ready for prayer", "Mop", "Something I thought of"] });
    const { hand } = await see(); expect(hand.any.map((p) => p.tag)).toEqual(["", "late", "due tomorrow", "", ""]); expect(hand.any[1].late).toBe(true);
  });
  it("not someday, not the store, not what he's waiting on, not another day's", async () => {
    await add("Learn Hebrew", { someday: true, when: null }); await add("Eggs", { grocery: { cat: "x", store: null } as never }); await add("Tile", { waiting: { who: "Chris", since: T, followUp: null } as never }); await add("Friday thing", { when: "2027-01-01" });
    expect(await lay()).toEqual({});
  });
  it("his one thing leads", async () => { await add("Mop", { important: true }); const t = await add("Fix the door"); expect(await lay(T, { one: { taskId: t.id, done: false } })).toEqual({ Anytime: ["Fix the door", "Mop"] }); });
  it("“tonight” is already somewhere", async () => { await add("Fold the laundry", { tod: "evening" }); await add("Mop", { tod: "morning" }); expect(await lay()).toEqual({ Tonight: ["Fold the laundry"], "Before work": ["Mop"] }); });
  it("one with a time isn't loose until the time has gone by; then it says when it was", async () => {
    const t = await add("Call Dave", { time: "09:00" }); await addBlock({ day: T, start: "09:00", end: "09:30", kind: "head", title: "Call Dave", steps: [], source_type: "task", source_id: t.id });
    expect(await lay()).toEqual({}); at = "10:15"; expect(await lay()).toEqual({ Anytime: ["Call Dave"] }); expect((await see()).hand.any[0].tag).toBe("was 9:00");
  });
  it("tomorrow has its own; nothing from today's list shows there", async () => { await add("Mop"); await add("Salt", { when: TOM }); expect(await lay(TOM)).toEqual({ Anytime: ["Salt"] }); });
});

describe("put anywhere, and back", () => {
  it("into a stretch: no clock, and the task knows it's the evening", async () => {
    const t = await add("Clean the garbage cans"), undo = await put("Clean the garbage cans", "Tonight");
    expect(await lay()).toEqual({ Tonight: ["Clean the garbage cans"] }); expect(await task(t)).toMatchObject({ when: T, time: null, tod: "evening" });
    await undo(); expect(await lay()).toEqual({ Anytime: ["Clean the garbage cans"] }); expect((await task(t)).tod ?? null).toBeNull();
  });
  it("from one stretch to another it's still one piece; and at work is a place too", async () => {
    await add("Mop"); await put("Mop", "Tonight"); await put("Mop", "At work"); expect(await lay()).toEqual({ "At work": ["Mop"] }); expect((await loadDay(T)).filter((b) => b.title === "Mop")).toHaveLength(1);
  });
  it("in the order he put them there", async () => { for (const x of ["One", "Two", "Three"]) { await add(x); } for (const x of ["Two", "Three", "One"]) await put(x, "Tonight"); expect(await lay()).toEqual({ Tonight: ["Two", "Three", "One"] }); });
  it("at a time: it's on the clock, and the task has the time (so it buzzes)", async () => {
    const t = await add("Call Dave"), undo = await timeIt(await piece("Call Dave"), T, "14:00"); expect(await lay()).toEqual({}); expect((await task(t)).time).toBe("14:00"); const b = (await loadDay(T)).find((x) => x.title === "Call Dave")!; expect([b.start, b.loose ?? null]).toEqual(["14:00", null]);
    await undo(); expect(await lay()).toEqual({ Anytime: ["Call Dave"] }); expect((await task(t)).time).toBeNull();
  });
  it("anytime: loose again", async () => { await add("Mop"); await put("Mop", "Tonight"); await loosen(await piece("Mop"), T); expect(await lay()).toEqual({ Anytime: ["Mop"] }); });
  it("tomorrow, and back with Undo to the very stretch it was in", async () => {
    await add("Mop"); await put("Mop", "Tonight"); const undo = await toDay(await piece("Mop"), TOM); expect(await lay()).toEqual({}); expect(Object.values(await lay(TOM)).flat()).toEqual(["Mop"]);
    await undo(); expect(await lay()).toEqual({ Tonight: ["Mop"] }); expect(await lay(TOM)).toEqual({});
  });
  it("not today is tomorrow for a task", async () => { const t = await add("Mop"); await notToday(await piece("Mop"), T); expect((await task(t)).when).toBe(TOM); });
  it("a stretch that goes by doesn't make it late: it's just loose again", async () => {
    await add("Mop"); await put("Mop", "Before work"); at = "09:30"; expect(await lay()).toEqual({ Anytime: ["Mop"] }); expect((await see()).hand.any[0]).toMatchObject({ late: false, tag: "" });
  });
  it("an extra moves like the rest; to tomorrow, today's goes and tomorrow's comes", async () => {
    await takeExtra(T, "study", "06:00"); expect(await lay()).toEqual({ Tonight: ["Study"] }); await put("Study", "Before work"); expect(await lay()).toEqual({ "Before work": ["Study"] });
    const undo = await toDay(await piece("Study"), TOM); expect(await lay()).toEqual({}); expect(await lay(TOM)).toEqual({ Evening: ["Study"] }); await undo(); expect(await lay()).toEqual({ "Before work": ["Study"] }); expect(await lay(TOM)).toEqual({});
  });
  it("carried across to tomorrow's evening", async () => { await add("Mop"); const p = await piece("Mop"), { s } = await spot("Evening", TOM); await placePiece(p, TOM, s, null); expect(await lay()).toEqual({}); expect(await lay(TOM)).toEqual({ Evening: ["Mop"] }); });
  it("which stretch “tonight” is, when home runs late", async () => { const { shape } = await see(); expect(spotForTod(shape, "evening")?.name).toBe("Tonight"); expect(spotForTod(shape, "afternoon")?.name).toBe("At work"); expect(spotForTod(shape, null)).toBeNull(); });
});

describe("lay it out for me", () => {
  it("a handyman job on a church day has no place of its own: it stays loose", async () => {
    await add("Measure for the fence"); const { hand, shape, now } = await see(), { layOut } = await import("../src/lib/pieces");
    expect((await layOut(hand.any, T, shape, now, () => "handyman")).n).toBe(0); expect(await lay()).toEqual({ Anytime: ["Measure for the fence"] });
  });
  it("work at work, calls on the drive, home things at home, study in the evening; one Undo", async () => {
    await add("Order furnace filters"); await add("Call Thomas"); await add("Mow the lawn"); await add("Read chapter 6");
    const r = await layOutDay(T, T); expect(r.n).toBe(4); expect(sorted(await lay())).toEqual({ "At work": ["Order furnace filters"], "On the drive": ["Call Thomas"], Tonight: ["Mow the lawn", "Read chapter 6"] });
    await r.undo(); expect(Object.keys(await lay())).toEqual(["Anytime"]);
  });
  it("what he's placed himself stays where he put it", async () => { await add("Order filters"); await add("Mop"); await put("Order filters", "Before work"); await layOutDay(T, T); expect(await lay()).toEqual({ "Before work": ["Order filters"], "At work": ["Mop"] }); });
  it("late at night there's nowhere left, and nothing moves", async () => { at = "22:30"; await add("Mop"); const r = await layOutDay(T, T); expect([r.n, r.had]).toEqual([0, 1]); expect(await lay()).toEqual({ Anytime: ["Mop"] }); });
});

describe("where a finger lets go", () => {
  const Z = [{ id: "work", top: 100, bottom: 160, left: 20, right: 370 }, { id: "tonight", top: 170, bottom: 300, left: 20, right: 370 }, { id: "tomorrow", top: 400, bottom: 460, left: 20, right: 180 }];
  it("inside one, that one; just past the edge, the nearest; out in the open, nowhere", () => {
    expect(landing(120, 200, Z)).toBe("work"); expect(landing(165, 200, Z)).toBe("work"); expect(landing(320, 200, Z)).toBe("tonight"); expect(landing(350, 200, Z)).toBeNull(); expect(landing(430, 100, Z)).toBe("tomorrow"); expect(landing(430, 330, Z)).toBeNull();
  });
  it("a small one inside a big one wins", () => { expect(landing(200, 100, [...Z, { id: "row", top: 180, bottom: 220, left: 20, right: 370 }])).toBe("row"); });
});
