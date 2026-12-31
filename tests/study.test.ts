import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { activePlans, dueDay, howLong, logStudy, makePlan, missStudy, slotsOn, spread, studiedSaid, studySaid, studyStore, studyView, turnFor, type Slot, type StudyPlan } from "../src/lib/study";
import { fillWeek, loadWeek, swapDay } from "../src/lib/week";
import { addDays } from "../src/lib/time";
import * as H from "../src/head/store";

/* Dec 26, X4: a due date becomes evenings. Tue Dec 29 2026. His Study time is 45 minutes, every evening but Saturday. */
const TUE = "2026-12-29";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
const at = (iso: string) => vi.setSystemTime(new Date(iso));
beforeEach(async () => { at("2026-12-29T18:00:00Z"); await db.delete(); await db.open(); }); // Tue 10 AM Pacific
const P = (id: string, due: string, mins: number, x: Partial<StudyPlan> = {}): StudyPlan => ({ id, title: id, due, mins, made: 1, taskId: null, log: [], ...x });
const days = (from: string, n: number, skip: number[] = [6]): Slot[] => Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d) => !skip.includes(new Date(d + "T12:00:00Z").getUTCDay())).map((day) => ({ day, mins: 45, start: "19:30", end: "20:15", key: "" }));

describe("who gets which evening", () => {
  it("6 hours by January 9 is 8 evenings, the last the day before at the latest, none on Saturday", () => {
    const s = spread([P("paper", "2027-01-09", 360)], days(TUE, 14), TUE);
    expect(s.turns.length).toBe(8);
    expect(s.turns.map((t) => t.day)).toEqual(["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"]);
    expect([s.turns[0].n, s.turns[0].of]).toEqual([1, 8]); expect(s.spare.get("paper")).toBe(2); expect(s.short.size).toBe(0);
  });
  it("two at once: the tight one first, both done in time when they can be", () => {
    const s = spread([P("paper", "2027-01-15", 45 * 6), P("quiz", "2027-01-01", 90)], days(TUE, 20), TUE);
    expect(s.turns.slice(0, 3).map((t) => t.plan)).toEqual(["quiz", "quiz", "paper"]);
    expect(s.short.size).toBe(0);
    for (const t of s.turns) expect(t.day < (t.plan === "quiz" ? "2027-01-01" : "2027-01-15")).toBe(true);
  });
  it("won't fit: says how much is left over", () => {
    const s = spread([P("paper", "2027-01-01", 360)], days(TUE, 10), TUE);
    expect(s.turns.length).toBe(3); expect(s.short.get("paper")).toBe(360 - 135);
  });
  it("whatever the mix, every evening goes to one thing that isn't past due, and nothing gets more than it needs", () => {
    let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let k = 0; k < 400; k++) {
      const plans = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => P("p" + i, addDays(TUE, Math.floor(r() * 25)), 30 + Math.floor(r() * 12) * 30, { made: i }));
      const slots = days(TUE, 26, r() < 0.5 ? [6] : [6, 0, 3]);
      const s = spread(plans, slots, TUE);
      expect(new Set(s.turns.map((t) => t.day)).size).toBe(s.turns.length);
      for (const p of plans) {
        const mine = s.turns.filter((t) => t.plan === p.id), got = mine.reduce((n, t) => n + t.mins, 0);
        expect(mine.every((t) => t.day < p.due || (p.due === TUE && t.day === TUE))).toBe(true);
        expect(got - p.mins).toBeLessThan(45);
        if (!s.short.has(p.id)) expect(got).toBeGreaterThanOrEqual(p.mins); else expect(got + s.short.get(p.id)!).toBe(p.mins);
      }
      // If one alone would have fit and nothing else wanted those evenings, it does.
      if (plans.length === 1 && slots.filter((x) => x.day < plans[0].due).length * 45 >= plans[0].mins) expect(s.short.size).toBe(0);
    }
  });
});

describe("said out loud", () => {
  const s = (t: string) => studySaid(t, TUE);
  it("what, by when, how long", () => {
    expect(s("Greek paper due January 9, about 6 hours")).toEqual({ title: "Greek paper", due: "2027-01-09", mins: 360 });
    expect(s("my theology paper is due January 9 and it'll take about six hours")).toEqual({ title: "Theology paper", due: "2027-01-09", mins: 360 });
    expect(s("I have a Greek quiz Friday, 2 hours of studying")).toEqual({ title: "Greek quiz", due: "2027-01-01", mins: 120 });
    expect(s("study plan for the Hebrew midterm due Jan 20, 8 hours")).toEqual({ title: "Hebrew midterm", due: "2027-01-20", mins: 480 });
    expect(s("I need 3 hours for the church history essay by next Thursday")).toMatchObject({ title: "Church history essay", mins: 180 });
    expect(s("plan study time for my final due January 15")).toMatchObject({ due: "2027-01-15", mins: null });
  });
  it("not school, or not a plan: left alone", () => {
    for (const t of ["call Dave Friday", "paper due January 9", "quote for Smith due Thursday, 2 hours", "buy paper towels Friday", "lunch with Seth Friday at noon", "2 hours at the Smith job", "how long is the test?"]) expect(s(t), t).toBe(null);
  });
  it("time and days", () => {
    expect([howLong("about 6 hours"), howLong("half an hour"), howLong("an hour and a half"), howLong("eight hours"), howLong("45 minutes"), howLong("Friday")]).toEqual([360, 30, 90, 480, 45, null]);
    expect(dueDay("due Jan 9", TUE)?.day).toBe("2027-01-09"); expect(dueDay("due December 30th", TUE)?.day).toBe("2026-12-30");
  });
  it("I studied an hour on the paper", () => {
    expect(studiedSaid("I studied an hour on the paper")).toEqual({ mins: 60, what: "paper" });
    expect(studiedSaid("studied 45 minutes")).toEqual({ mins: 45, what: null });
    expect(studiedSaid("worked on the Smith deck 3 hours")).toBe(null);
  });
});

describe("live, with his real week", () => {
  it("tonight's turn; done tonight moves on; a missed night just shifts", async () => {
    const { plan } = await makePlan("Greek paper", "2027-01-09", 360);
    let v = await studyView(TUE, 600);
    expect(turnFor(v, TUE)).toMatchObject({ t: { n: 1, of: 8 }, p: { title: "Greek paper" } }); expect(v.ask).toBe(null);
    await logStudy(plan.id, TUE, 45);
    v = await studyView(TUE, 20 * 60 + 30);
    expect(turnFor(v, TUE)).toBe(null); expect(v.spread.turns[0]).toMatchObject({ day: "2026-12-30", n: 2, of: 8 }); expect(v.ask).toBe(null);
    // Wednesday passes with no word: Thursday morning asks once, and the plan still finishes in time.
    at("2026-12-31T17:00:00Z");
    v = await studyView("2026-12-31", 9 * 60);
    expect(v.ask).toMatchObject({ plan: { title: "Greek paper" }, turn: { day: "2026-12-30" } });
    expect(v.spread.turns.length).toBe(7); expect(v.spread.short.size).toBe(0);
    await missStudy(plan.id, "2026-12-30");
    expect((await studyView("2026-12-31", 9 * 60)).ask).toBe(null);
  });
  it("doesn't ask about an evening before the plan was made", async () => {
    await makePlan("Greek paper", "2027-01-09", 360);
    expect((await studyView(TUE, 600)).ask).toBe(null);
  });
  it("a day changed to off keeps no Study time it doesn't have; a skipped one doesn't count", async () => {
    await fillWeek(TUE, null, undefined, ["study"]); // a paper has evenings planned: Study is part of the day
    expect((await slotsOn(TUE, await loadWeek())).length).toBe(1);
    const b = (await db.blocks.where("day").equals(TUE).toArray()).find((x) => x.title === "Study")!;
    await db.blocks.update(b.id, { status: "skipped" });
    expect(await slotsOn(TUE, await loadWeek())).toEqual([]);
    await swapDay("2026-12-30", "off");
    expect((await slotsOn("2026-12-30", await loadWeek())).length).toBeLessThanOrEqual(1);
  });
  it("the deadline is a task: checking it off ends the plan, moving it moves the plan", async () => {
    const t = await H.createTask({ title: "Greek paper", due: "2027-01-09" });
    const { plan, undo } = await makePlan("Greek paper", "2027-01-09", 360);
    expect(plan.taskId).toBe(t.id); expect((await db.tasks.toArray()).length).toBe(1);
    await H.updateTask(t.id, { due: "2027-01-05" });
    expect((await activePlans(TUE))[0].due).toBe("2027-01-05");
    const back = await H.completeTask(t.id); expect(await activePlans(TUE)).toEqual([]); await back();
    expect((await activePlans(TUE)).length).toBe(1);
    await makePlan("greek paper", "2027-01-12", 480); expect((await studyStore.all()).length).toBe(1);
    await undo(); expect((await studyStore.all()).length).toBe(0); expect((await db.tasks.get(t.id))!.status).toBe("open");
  });
});

describe("through Talk", () => {
  it("planned, asked about, counted, and it asks how long when he doesn't say", async () => {
    const { say, tapChip, clearThread } = await import("../src/lib/talk"); clearThread();
    expect((await say("Greek paper due January 9, about 6 hours")).reply.text).toBe("Greek paper, due Sat Jan 9: 8 evenings, starting tonight. You'd finish Wed Jan 6 with 2 to spare.");
    expect((await say("what should I study tonight?")).reply.text).toBe("Tonight: Greek paper, evening 1 of 8.");
    expect((await say("I studied an hour and a half on the paper")).reply.text).toMatch(/^1½ hours toward Greek paper\. 6 evenings/);
    expect((await say("how's the paper coming?")).reply.text).toMatch(/^Greek paper, due Sat Jan 9: 1½ hours done, 4½ hours to go\. 6 evenings/);
    await say("undo that"); // the question changed nothing: this undoes the hour and a half
    expect((await activePlans(TUE))[0].log).toEqual([]);
    const r = await say("Hebrew essay due January 20");
    await tapChip(r.reply.id, r.reply.chips!.find((c) => c.act === "study")!);
    expect((await say("3")).reply.text).toMatch(/^Hebrew essay, due Wed Jan 20: 4 evenings/);
    expect((await activePlans(TUE)).length).toBe(2);
    await say("done with the Greek paper");
    expect((await activePlans(TUE)).map((p) => p.title)).toEqual(["Hebrew essay"]);
  });
  it("too much for the time left: it says so, and offers his day off", async () => {
    const { say, tapChip, clearThread } = await import("../src/lib/talk"); clearThread();
    const r = await say("theology paper due next Wednesday, 8 hours"); // Jan 6: seven evenings, 5¼ hours
    expect(r.reply.text).toMatch(/won't fit\.$/);
    const extra = r.reply.chips!.filter((c) => c.act === "extra");
    expect(extra[0].label).toMatch(/^2 hours Monday at 9$/);
    await tapChip(r.reply.id, extra[0]);
    const v = await studyView(TUE, 600);
    expect(v.spread.turns.filter((t) => t.day === "2027-01-04").map((t) => t.mins)).toEqual([120, 45]);
    await say("undo"); expect((await studyView(TUE, 600)).spread.turns.filter((t) => t.day === "2027-01-04").length).toBe(1);
  });
  it("block two hours for it, or for anything", async () => {
    const { say, clearThread } = await import("../src/lib/talk"); clearThread();
    await say("Greek paper due January 9, about 6 hours");
    expect((await say("block 2 hours Friday at 1 for the paper")).reply.text).toBe("On your day: Greek paper, Friday 1–3 PM.");
    expect((await say("set aside an hour tomorrow at 6 for the shed roof")).reply.text).toBe("On your day: Shed roof, tomorrow 6–7 PM.");
    expect((await studyView(TUE, 600)).spread.turns.find((t) => t.day === "2027-01-01")).toMatchObject({ mins: 120 });
  });
});
