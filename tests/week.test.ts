import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/lib/db";
import { loadDay, softDelete, updateBlock } from "../src/lib/river";
import { blocksFor, dayShape, defaultWeek, dowOf, dropEvery, fillWeek, isReal, keepEvery, loadWeek, resetWeek, weekKeyOf } from "../src/lib/week";
import { moment, fitOf, tasksThatFit } from "../src/lib/coach";
import type { Task } from "../src/head/types";
import { setFocus } from "../src/lib/focus";

const WED = "2026-11-18", THU = "2026-11-19", SAT = "2026-11-21", SUN = "2026-11-22", MON = "2026-11-23", TUE = "2026-11-24";
const titles = async (d: string) => (await loadDay(d)).map((b) => `${b.start} ${b.title}`);
beforeEach(async () => { await db.delete(); await db.open(); setFocus({ lighter: false }); }); // steps on: these tests check them (lighter days: below)

describe("his usual week", () => {
  it("matches what he said: up at 6 (Dec 30), work Wed/Thu 8–4:30, Fri 11–5, Sat 2–8, Sun 6:30–5, Tuesday handyman, Monday off", () => {
    const w = defaultWeek();
    expect(dowOf(WED)).toBe(3);
    const work = (d: string) => blocksFor(w, d).find((b) => b.key === "work");
    expect([work(WED)?.start, work(WED)?.end]).toEqual(["08:00", "16:30"]);
    expect([work("2026-11-20")?.start, work("2026-11-20")?.end]).toEqual(["11:00", "17:00"]);
    expect([work(SAT)?.start, work(SAT)?.end]).toEqual(["14:00", "20:00"]);
    expect([work(SUN)?.start, work(SUN)?.end]).toEqual(["06:30", "17:00"]);
    expect(work(MON)).toBeUndefined();
    expect(blocksFor(w, TUE).some((b) => b.title === "Handyman jobs")).toBe(true);
    for (let i = 0; i < 7; i++) expect(w.days[i][0]).toMatchObject({ key: "morning", start: "06:00", title: "Devotional" });
    expect(blocksFor(w, SAT).some((b) => b.key === "study")).toBe(false); // works till 8
    expect(blocksFor(w, THU).find((b) => b.key === "wind")?.steps?.[0].label).toBe("Gym bag by the door"); // Friday is a gym day
    expect(blocksFor(w, SAT).find((b) => b.key === "wind")?.steps?.[0].label).toBe("Phone on charger"); // no gym Sunday
    // no two real blocks of a day overlap, and each ends after it starts (the extras wait for his yes, so they may)
    for (const day of w.days.map((d) => d.filter(isReal))) {
      const s = [...day].sort((a, b) => a.start.localeCompare(b.start));
      for (let i = 0; i < s.length; i++) {
        expect(s[i].end > s[i].start).toBe(true);
        if (i) expect(s[i].start >= s[i - 1].end).toBe(true);
      }
    }
  });

  it("only what's real lands by itself, once: no morning, no study, no closing the day, no winding down (Dec 30); what he takes off stays off", async () => {
    expect(await fillWeek(WED, undefined)).toBe(4);
    expect(await titles(WED)).toEqual(["07:40 Drive to work", "08:00 Work", "16:30 Drive home", "17:00 Home · Abby + baby"]);
    expect(await fillWeek(WED, null)).toBe(0);
    await softDelete((await loadDay(WED)).find((b) => weekKeyOf(b) === "family")!.id);
    expect(await fillWeek(WED, null)).toBe(0);
    expect((await titles(WED)).some((t) => /Home/.test(t))).toBe(false);
    expect(await fillWeek(MON, null)).toBe(1); // his day off, and nothing else on it
    expect(await titles(MON)).toEqual(["08:00 Day off"]);
  });
  it("workouts switched on: the drive to the gym ends when Body's workout starts", async () => {
    await fillWeek(WED, undefined);
    expect(await fillWeek(WED, "06:15")).toBe(1);
    expect((await titles(WED))[0]).toBe("05:55 Drive to the gym");
    expect(await fillWeek(WED, "06:00")).toBe(0);
  });
  it("study lands by itself while a paper has evenings planned, in its stretch, with no clock", async () => {
    expect(await fillWeek(WED, null, undefined, ["study"])).toBe(5);
    const study = (await loadDay(WED)).find((b) => b.title === "Study")!;
    expect([study.start, study.loose]).toEqual(["19:30", "in"]);
    expect(study.steps.map((s) => s.label)).toEqual(["Open this week's lesson", "Read", "Write 3 notes"]);
  });

  it("'Every Wednesday' keeps his change, and today's untouched blocks follow; undo puts it back", async () => {
    await fillWeek(WED, null);
    await fillWeek(THU, null);
    const work = (await loadDay(WED)).find((b) => b.title === "Work")!;
    await updateBlock(work.id, { start: "08:00", end: "17:00", kind: "head", title: "Work", icon: "briefcase", steps: [] });
    const undo = await keepEvery({ ...work, end: "17:00" }, [], WED);
    expect(blocksFor(await loadWeek(), "2026-11-25").find((b) => b.key === "work")?.end).toBe("17:00");
    expect(blocksFor(await loadWeek(), THU).find((b) => b.key === "work")?.end).toBe("16:30"); // only Wednesdays
    await undo();
    expect(blocksFor(await loadWeek(), "2026-11-25").find((b) => b.key === "work")?.end).toBe("16:30");
  });

  it("'Not on Wednesdays' takes it off the week and off today; a block he made joins the week", async () => {
    await fillWeek(WED, null);
    const home = (await loadDay(WED)).find((b) => weekKeyOf(b) === "family")!;
    const undo = await dropEvery(home, WED);
    expect(blocksFor(await loadWeek(), WED).some((b) => b.key === "family")).toBe(false);
    expect((await titles(WED)).some((t) => /Home/.test(t))).toBe(false);
    await undo();
    expect((await titles(WED)).some((t) => /Home/.test(t))).toBe(true);
    // a block he added himself → every Wednesday
    const { addBlock } = await import("../src/lib/river");
    const { id } = await addBlock({ day: WED, start: "12:00", end: "12:30", kind: "life", title: "Lunch walk", steps: [] });
    await keepEvery((await db.blocks.get(id))!, [], WED);
    expect(blocksFor(await loadWeek(), "2026-11-25").some((b) => b.title === "Lunch walk")).toBe(true);
    expect(await fillWeek(WED, null)).toBe(0); // it's already there: not twice
  });

  it("a change to the week moves tomorrow's untouched blocks, never ones he changed", async () => {
    await fillWeek(THU, null);
    const home = (await loadDay(THU)).find((b) => weekKeyOf(b) === "family")!;
    await updateBlock(home.id, { start: "17:15", end: "19:00", kind: home.kind, title: home.title, icon: home.icon, steps: [] }); // home a little later on Thursday
    const w = await loadWeek(), find = async (k: string) => (await loadDay(THU)).find((b) => weekKeyOf(b) === k)?.start;
    const next = { v: 1 as const, days: w.days.map((d, i) => (i === 4 ? d.map((b) => (b.key === "family" ? { ...b, start: "17:30" } : b.key === "work" ? { ...b, start: "09:00" } : b)) : d)) };
    const { saveWeek } = await import("../src/lib/week");
    await saveWeek(next, WED);
    expect([await find("work"), await find("family")]).toEqual(["09:00", "17:15"]);
    await resetWeek(WED);
    expect(await find("work")).toBe("08:00");
  });

  it("the morning buzz says the day's shape, and that the rest is open", () => {
    const w = defaultWeek();
    expect(dayShape(w, WED, null)).toEqual({ title: "Work 8–4:30", body: "Open until 7:40. Look it over and move what you like.", at: "06:00" });
    expect(dayShape(w, WED, { title: "Shoulders & Abs", start: "06:00" })).toEqual({ title: "Shoulders & Abs at 6 · work 8–4:30", body: "Look it over and move what you like.", at: "06:00" });
    expect(dayShape(w, TUE, null, "05:30").at).toBe("05:30");
    expect(dayShape(w, TUE, null).title).toBe("Handyman jobs");
    expect(dayShape(w, MON, null)).toMatchObject({ title: "Day off", body: "The day is open. Look it over and move what you like." });
  });
});

describe("Today as a coach", () => {
  const B = (id: string, start: string, end: string | null, extra: Record<string, unknown> = {}) => ({ id, day: WED, start, end, kind: "head", icon: "x", title: id, status: "open", steps: [], doneCount: 0, created_at: "", updated_at: "", deleted_at: null, done_at: null, ...extra }) as never;
  const day = [B("Morning", "04:30", "05:30"), B("Drive", "07:40", "08:00"), B("Work", "08:00", "16:30"), B("Chapel", "08:30", "09:00"), B("Lunch", "12:00", "13:00"), B("Home", "17:00", "19:00")];
  const at = (hm: string) => { const [h, m] = hm.split(":").map(Number); return moment(day, h * 60 + m); };
  it("now is what's running by the clock; the most specific block wins", () => {
    expect(at("07:45").now?.id).toBe("Drive");
    expect([at("07:45").next?.id, at("07:45").later?.id]).toEqual(["Work", "Chapel"]);
    expect(at("08:40").now?.id).toBe("Chapel");
    expect(at("08:40").next?.id).toBe("Lunch");
    expect(at("09:10").now?.id).toBe("Work");
    expect(at("13:05").next?.id).toBe("Home");
  });
  it("between blocks it's free time until the next; before the day and after it are rest", () => {
    expect(at("06:00").free).toEqual({ from: 330, until: 460 });
    expect(at("03:00").free).toEqual({ from: null, until: 270 });
    expect(at("20:00").over).toBe(true);
    expect(at("20:00").now).toBeNull();
  });
  it("a block he finished or skipped isn't now any more", () => {
    const m = moment([B("Lift", "06:00", "07:00", { status: "done" }), B("Work", "08:00", "16:30")], 6 * 60 + 30);
    expect(m.now).toBeNull();
    expect(m.free).toEqual({ from: 390, until: 480 });
  });
  it("calls fit the drive, jobs fit handyman day, anything fits free time; family and work stay clear", () => {
    const T = (title: string, extra: Partial<Task> = {}) => ({ id: title, title, grocery: null, due: null, ...extra }) as Task;
    const tasks = [T("Call Dave back"), T("Fix the Jones gate"), T("Pay Prime Visa", { due: "2026-11-20" }), T("Read chapter 4"), T("Eggs", { grocery: { cat: "x", store: null } })];
    const area = () => "";
    expect(tasksThatFit(fitOf({ icon: "drive", title: "Drive to work" }), tasks, area).map((t) => t.title)).toEqual(["Call Dave back"]);
    expect(tasksThatFit(fitOf({ icon: "job", title: "Handyman jobs" }), tasks, area).map((t) => t.title)).toEqual(["Fix the Jones gate"]);
    expect(tasksThatFit(fitOf({ icon: "study", title: "Study" }), tasks, area).map((t) => t.title)).toEqual(["Read chapter 4"]);
    expect(tasksThatFit(fitOf(null), tasks, area).map((t) => t.title)).toEqual(["Pay Prime Visa", "Call Dave back", "Fix the Jones gate"]);
    expect(tasksThatFit(fitOf({ icon: "heart", title: "Home · Abby + baby" }), tasks, area)).toEqual([]);
    expect(tasksThatFit(fitOf({ icon: "briefcase", title: "Work" }), tasks, area)).toEqual([]);
  });
});

describe("a day that isn't like the rest", () => {
  it("Tuesday becomes a work day (Thanksgiving week), then back to usual; what he ticked stays; the week doesn't refill it", async () => {
    const { swapDay, kindOf } = await import("../src/lib/week");
    const { toggleStep } = await import("../src/lib/river");
    await fillWeek(TUE, null, undefined, ["study"]);
    const study = (await loadDay(TUE)).find((b) => b.title === "Study")!;
    await toggleStep(study.steps[0].id); // the lesson's open already
    const undo = await swapDay(TUE, "work");
    expect(await kindOf(TUE)).toBe("work");
    const t = await titles(TUE);
    expect(t).toContain("08:00 Work");
    expect(t).toContain("07:40 Drive to work");
    expect(t.some((x) => /Handyman/.test(x))).toBe(false);
    expect(t.filter((x) => /Study/.test(x))).toEqual(["19:30 Study"]); // what he picked stays, and isn't doubled
    expect(await fillWeek(TUE, null)).toBe(0);
    await swapDay(TUE, "usual");
    expect(await kindOf(TUE)).toBe("usual");
    const back = await titles(TUE);
    expect(back).toContain("07:30 Handyman jobs");
    expect(back.some((x) => /Work$/.test(x))).toBe(false);
    void undo;
  });
  it("a work day becomes a day off; undo puts it back", async () => {
    const { swapDay } = await import("../src/lib/week");
    await fillWeek(THU, null);
    const undo = await swapDay(THU, "off");
    expect(await titles(THU)).toEqual(["08:00 Day off"]);
    await undo();
    expect((await titles(THU)).includes("08:00 Work")).toBe(true);
  });
});

describe("lighter days (Dec 10: only what's real)", () => {
  it("Study comes as a quiet line; work and the drives are as before", async () => {
    setFocus({ lighter: true });
    await fillWeek(WED, null, undefined, ["study"]);
    const day = await loadDay(WED);
    expect(day.find((b) => b.title === "Study")?.steps.length).toBe(0);
    expect(day.map((b) => b.title)).toContain("Drive to work");
  });
});
