import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { dueAt, dueLists, isDone, listAsk, listBuzzes, listNamed, listSaid, listStore, makeList, shiftOf, STARTERS, startOver, stepsFrom, stepsSaid, ticked, tickStep, whenFrom, whenWords, type CheckList } from "../src/lib/lists";
import { fillWeek, swapDay } from "../src/lib/week";
import { understand } from "../src/lib/talk-words";
import { clearThread, say } from "../src/lib/talk";
import { pieces } from "../src/head/dump-sort";

/* Dec 26, X2: building rounds, Sunday open, Saturday close. Comes up with the shift, a tap a step, fresh next time. */
const SUN = "2027-01-03", MON = "2027-01-04", SAT = "2027-01-02"; // he works Sun 6:30–5 and Sat 2–8, Monday is off
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
const at = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(async () => { at("2027-01-03T15:00:00Z"); await db.delete(); await db.open(); clearThread(); }); // Sunday 7:00 AM Pacific
const L = (x: Partial<CheckList>): CheckList => ({ id: "l", name: "Sunday open", steps: stepsFrom("Unlock\nHeat\nSalt"), days: [0], at: "start", buzz: true, made: 1, ...x });

describe("said out loud", () => {
  it("a new one, however he puts it", () => {
    const s = (t: string) => listSaid(t, pieces);
    expect(s("Sunday open checklist: unlock the doors, turn on the heat and salt the walks")).toEqual({ name: "Sunday open", steps: ["Unlock the doors", "Turn on the heat", "Salt the walks"], days: [0], at: "start" });
    expect(s("make a checklist for Saturday close: empty the trash, lock the doors, set the alarm")).toMatchObject({ name: "Saturday close", days: [6], at: "end", steps: ["Empty the trash", "Lock the doors", "Set the alarm"] });
    expect(s("building rounds: check the boilers, walk the halls, lights")).toMatchObject({ name: "Building rounds", days: [], at: "ask" });
    expect(s("make a checklist called security sweep with check the lobby then the parking lot then the kids wing")).toMatchObject({ name: "Security sweep", steps: ["Check the lobby", "The parking lot", "The kids wing"] });
    expect(s("Sunday open checklist: unlock the doors turn on the heat salt the walks check the restrooms")!.steps.length).toBeGreaterThanOrEqual(3); // no commas
  });
  it("lists that aren't checklists stay what they were", () => {
    for (const t of ["my to-do list for tomorrow: call Dave, salt the walks", "grocery list: milk, eggs", "Backyard: rake, mow, haul the brush", "call Dave", "prayer list", "things to do: a, b, c", "tomorrow: call Dave, fix the door"]) expect(listSaid(t, pieces), t).toBe(null);
  });
  it("his lists by name, close enough", () => {
    const ls = [{ name: "Sunday open" }, { name: "Saturday close" }, { name: "Building rounds" }];
    expect(listNamed("the sunday opening checklist", ls)?.name).toBe("Sunday open");
    expect(listNamed("building round", ls)?.name).toBe("Building rounds");
    expect(listNamed("the garage", ls)).toBe(null);
    expect(listAsk("start building rounds", ls)).toEqual({ do: "open", name: "Building rounds" });
    expect(listAsk("Building rounds", ls)).toEqual({ do: "open", name: "Building rounds" });
    expect(listAsk("add check the boilers to Sunday open", ls)).toEqual({ do: "add", name: "Sunday open", step: "Check the boilers" });
    expect(listAsk("take salt off the Sunday open list", ls)).toEqual({ do: "take", name: "Sunday open", step: "salt" });
    expect(listAsk("what's left on Saturday close", ls)).toEqual({ do: "left", name: "Saturday close" });
    for (const t of ["add milk to my list", "open the garage", "what's left today", "Sunday I need to call Dave", "open house Sunday at 2", "close the garage Saturday"]) expect(listAsk(t, ls), t).toBe(null);
  });
  it("when it comes up, from its name", () => {
    expect(whenFrom("Saturday closing")).toEqual({ days: [6], at: "end" }); expect(whenFrom("Weekday lock up")).toEqual({ days: [1, 2, 3, 4, 5], at: "end" });
    expect(whenWords({ days: [0], at: "start" })).toBe("Sundays, when the shift starts"); expect(whenWords({ days: [3, 4, 5], at: "07:30" })).toBe("Wed, Thu, Fri, at 7:30");
    for (const s of STARTERS) expect(whenFrom(s.name), s.name).toEqual({ days: s.days, at: s.at });
  });
  it("steps from lines keep their ticks when only one word changes elsewhere", () => {
    const a = stepsFrom("- Unlock\n2. Heat\n\n• Salt"); expect(a.map((s) => s.text)).toEqual(["Unlock", "Heat", "Salt"]);
    const b = stepsFrom("Heat\nUnlock\nLights", a); expect([b[0].id, b[1].id]).toEqual([a[1].id, a[0].id]); expect(b[2].id).not.toBe(a[2].id);
    expect(stepsSaid("a door and a window, then trash")).toEqual(["A door and a window", "Trash"]);
  });
});

describe("it comes up with the shift", () => {
  it("open at the start, close an hour before the end, never on a day off", async () => {
    const sun = await shiftOf(SUN), sat = await shiftOf(SAT);
    expect(sun).toEqual({ start: "06:30", end: "17:00" });
    expect(dueAt(L({}), SUN, sun)).toBe(6 * 60 + 30); expect(dueAt(L({ days: [6], at: "end" }), SAT, sat)).toBe(19 * 60);
    expect(dueAt(L({}), MON, null)).toBe(null); expect(dueAt(L({ at: "ask" }), SUN, sun)).toBe(null); expect(dueAt(L({ at: "07:45" }), SUN, null)).toBe(465);
    expect(await shiftOf(MON)).toBe(null);
  });
  it("swapped to a day off: nothing comes up, nothing buzzes", async () => {
    await listStore.save(L({}));
    await fillWeek(SUN, null);
    expect((await dueLists(SUN, 7 * 60)).map((l) => l.name)).toEqual(["Sunday open"]);
    await swapDay(SUN, "off");
    expect(await dueLists(SUN, 7 * 60)).toEqual([]);
    expect((await listBuzzes(SUN, new Date(`${SUN}T00:00:00`).getTime())).filter((b) => b.id.endsWith(SUN))).toEqual([]);
  });
  it("buzzes when it comes up, this week only, and not once it's done", async () => {
    await listStore.save(L({ id: "a" })); await listStore.save(L({ id: "b", name: "Saturday close", days: [6], at: "end" })); await listStore.save(L({ id: "c", at: "ask" })); await listStore.save(L({ id: "d", buzz: false }));
    const b = await listBuzzes(SAT, new Date(`${SAT}T08:00:00`).getTime());
    expect(b.map((x) => [x.title, new Date(x.at).toTimeString().slice(0, 5)])).toEqual([["Saturday close", "19:00"], ["Sunday open", "06:30"]]);
    expect(b[1]).toMatchObject({ url: "/?open=list&id=a", body: "3 steps. First: Unlock." });
  });
});

describe("doing it", () => {
  it("a tap a step; the last one finishes it; tomorrow it's empty again", async () => {
    const l = L({}); await listStore.save(l);
    for (const s of l.steps.slice(0, 2)) expect((await tickStep("l", s.id, SUN))!.finished).toBe(false);
    const r = (await tickStep("l", l.steps[2].id, SUN))!; expect(r.finished).toBe(true);
    let now = (await listStore.get("l"))!;
    expect(isDone(now, SUN)).toBe(true); expect(now.log).toEqual([SUN]); expect(await dueLists(SUN, 8 * 60)).toEqual([]);
    expect(ticked(now, "2027-01-10").size).toBe(0);
    await r.undo(); expect(isDone((await listStore.get("l"))!, SUN)).toBe(false);
    await startOver("l", SUN); now = (await listStore.get("l"))!; expect(ticked(now, SUN).size).toBe(0);
  });
  it("quick taps all count (no tap undoes another)", async () => {
    const l = L({ steps: stepsFrom(Array.from({ length: 12 }, (_, i) => `Step ${i}`).join("\n")) }); await listStore.save(l);
    await Promise.all(l.steps.map((s) => tickStep("l", s.id, SUN)));
    expect(ticked((await listStore.get("l"))!, SUN).size).toBe(12);
  });
  it("through Talk: made, added to, asked about, opened, and a win when done", async () => {
    expect((await say("Sunday open checklist: unlock the doors, heat on, salt the walks")).reply.text).toBe("Sunday open is a checklist now: 3 steps. It comes up Sundays, when the shift starts.");
    expect((await say("add check the boilers to Sunday open")).reply.text).toBe("Added to Sunday open: Check the boilers.");
    const l = (await listStore.all())[0];
    await tickStep(l.id, l.steps[0].id, SUN);
    expect((await say("what's left on Sunday open?")).reply.text).toBe("3 left on Sunday open: Heat on, Salt the walks and Check the boilers.");
    expect((await say("take the boilers off Sunday open")).reply.text).toBe("Off Sunday open: Check the boilers.");
    for (const s of (await listStore.get(l.id))!.steps.slice(1)) await tickStep(l.id, s.id, SUN);
    expect((await say("what did I get done today?")).reply.text).toBe("1 thing today: Sunday open.");
    expect((await say("Sunday open checklist: unlock the doors, lights on")).reply.text).toMatch(/^Sunday open is updated: 2 steps/);
    expect((await listStore.all()).length).toBe(1);
    await say("undo that"); expect((await listStore.all())[0].steps.length).toBe(3);
    expect(understand("Sunday open", { today: SUN, lists: await listStore.all() })).toEqual({ k: "list", ask: { do: "open", name: "Sunday open" } });
  });
  it("makeList says it again: the same list, not a second one", async () => {
    await makeList(STARTERS[0]); await makeList({ ...STARTERS[0], name: "building rounds" });
    expect((await listStore.all()).length).toBe(1);
  });
});
