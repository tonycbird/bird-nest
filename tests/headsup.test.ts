/* Heads up (Dec 29): 30, 14, 7 and 1 day out, on the day, and after, until he says done. */
import { describe, expect, it } from "vitest";
import { aheadAnswer, aheadAsk, aheadList, dueSaid, dueWords, liveStep, promise, rangeOf, speaking, stepOf, stepsLeft, upBuzzes, upWords, type AheadFacts, type Dated } from "../src/lib/headsup";
import { FIRST_DATES } from "../src/lib/ahead";
import { understand } from "../src/lib/talk-words";
import { taskBuzzes } from "../src/lib/buzz";
import { parseQuick } from "../src/head/ranges";
import { addDays } from "../src/lib/time";
import type { Task } from "../src/head/types";

const T = "2026-12-29", at = (d: string, h = "12:00") => Date.parse(`${d}T${h}:00`);
const task = (x: Partial<Dated> = {}): Dated => ({ id: "t1", title: "Elk tag application", due: "2027-06-05", when: null, createdAt: at("2026-12-29"), ...x });

describe("the ladder", () => {
  it("follows one thing through every step, across New Year", () => {
    const t = task({ due: "2027-01-30", createdAt: at("2026-12-20") }), seen: string[] = [], got: [string, number][] = [];
    for (let d = "2026-12-20"; d <= "2027-02-02"; d = addDays(d, 1)) { const l = liveStep(t, d, seen); if (l) { got.push([d, l.step]); if (l.step > 0) seen.push(l.key); } }
    expect(got).toEqual([["2026-12-31", 30], ["2027-01-16", 14], ["2027-01-23", 7], ["2027-01-29", 1], ["2027-01-30", 0], ["2027-01-31", -1], ["2027-02-01", -1], ["2027-02-02", -1]]);
  });
  it("stays up until he waves it off, then comes back at the next step", () => {
    const t = task({ due: "2027-01-30", createdAt: at("2026-12-01") });
    expect(liveStep(t, "2027-01-03")?.step).toBe(30); expect(liveStep(t, "2027-01-03", ["2027-01-30:30"])).toBeNull();
    expect(liveStep(t, "2027-01-16", ["2027-01-30:30"])?.step).toBe(14);
  });
  it("told late: starts at the next step", () => {
    const t = task({ due: "2027-01-18" }); // 20 days out
    expect(liveStep(t, T)).toBeNull(); expect(liveStep(t, "2027-01-03")).toBeNull(); expect(liveStep(t, "2027-01-04")?.step).toBe(14);
    expect(stepsLeft("2027-01-18", T)).toEqual([14, 7, 1]); expect(promise("2027-01-18", T)).toBe("I'll bring it up 14, 7 and 1 day before.");
    expect(liveStep(task({ due: "2026-12-30" }), T)?.step).toBe(1); expect(promise("2026-12-30", T)).toBe("I'll keep it in front of you.");
  });
  it("done, or given a day of its own, it's quiet", () => {
    expect(liveStep({ ...task({ due: "2027-01-05", createdAt: 1 }), status: "done" }, T)).toBeNull();
    const t = task({ due: "2027-01-12", when: "2027-01-09", createdAt: 1 });
    expect(liveStep(t, "2027-01-05")).toBeNull(); expect(liveStep(t, "2027-01-11")?.step).toBe(1); expect(liveStep(t, "2027-01-12")?.step).toBe(0);
  });
  it("a window speaks once when it opens, then counts down to the close", () => {
    const t = task({ opens: "2027-05-01", createdAt: at("2026-12-29") });
    expect(liveStep(t, "2027-04-30")).toBeNull(); expect(liveStep(t, "2027-05-01")?.opens).toBe(true); expect(liveStep(t, "2027-05-02", ["2027-06-05:open"])).toBeNull();
    expect(liveStep(t, "2027-05-06", ["2027-06-05:open"])?.step).toBe(30); expect(liveStep(t, "2027-06-04", ["2027-06-05:open"])?.step).toBe(1);
  });
  it("steps by days", () => { expect([31, 30, 15, 14, 8, 7, 2, 1, 0, -1].map(stepOf)).toEqual([null, 30, 30, 14, 14, 7, 7, 1, 0, -1]); });
  it("a leap day and a year's end count right", () => { expect(dueWords("2027-01-01", T)).toBe("due Friday, Jan 1"); expect(dueWords("2026-12-25", T)).toBe("was due Friday"); expect(liveStep(task({ due: "2028-02-29", createdAt: 1 }), "2028-01-30")?.step).toBe(30); });
});

describe("the buzzes", () => {
  const now = at(T, "10:00");
  it("7 days and 1 day before, at 8, and only those", () => {
    const b = upBuzzes([task({ due: "2027-01-20", createdAt: at("2026-12-01") })], T, now);
    expect(b.map((x) => [x.id, new Date(x.at).getHours(), x.title])).toEqual([["up:t1:2027-01-20:7", 8, "Elk tag application · 7 days"], ["up:t1:2027-01-20:1", 8, "Elk tag application · tomorrow"]]);
    expect(b[0].body).toBe("It's due Wednesday, Jan 20. Do it now, or pick a day.");
  });
  it("planned weeks ahead, never for what's past, done, waved off, or not open yet", () => {
    expect(upBuzzes([task({ due: "2027-02-08", createdAt: 1 })], T, now)).toHaveLength(2); // 41 days: both are planned today
    expect(upBuzzes([task()], T, now)).toHaveLength(0); // June: later, when it's closer
    expect(upBuzzes([task({ due: T, createdAt: 1 }), { ...task({ due: "2027-01-10" }), status: "done" }], T, now)).toHaveLength(0);
    expect(upBuzzes([task({ due: "2027-01-10", createdAt: 1 })], T, now, [{ id: "t1", seen: ["2027-01-10:7"] }]).map((x) => x.id)).toEqual(["up:t1:2027-01-10:1"]);
    expect(upBuzzes([task({ due: "2027-01-10", when: "2027-01-08", createdAt: 1 })], T, now).map((x) => x.id)).toEqual(["up:t1:2027-01-10:1"]);
  });
  it("one that repeats buzzes every time, ticked or not", () => {
    const daily = { id: "b", title: "Read my Bible", notes: "", when: "2026-12-28", time: "05:00", status: "open", grocery: null, someday: false, repeat: { freq: "day", interval: 1, anchor: "2026-12-28" } } as unknown as Task;
    expect(taskBuzzes([daily], T, now).map((x) => x.id)).toEqual(["task:b:2026-12-30", "task:b:2026-12-31", "task:b:2027-01-01", "task:b:2027-01-02"]);
  });
});

describe("what he says", () => {
  const u = (s: string) => understand(s, { today: T });
  it("a date it runs out", () => {
    expect(u("remember my hunting license expires December 31")).toEqual({ k: "headsup", title: "Hunting license expires", due: "2026-12-31" });
    expect(dueSaid("the truck registration is up January 20", T)).toEqual({ title: "Truck registration", due: "2027-01-20" });
    expect(dueSaid("the passport needs to be renewed by March 3", T)).toEqual({ title: "Renew passport", due: "2027-03-03" });
    expect(dueSaid("truck tabs expire 3/31", T)).toEqual({ title: "Truck tabs expire", due: "2027-03-31" });
    expect(dueSaid("the lease is up June 1 2028", T)).toEqual({ title: "Lease", due: "2028-06-01" });
  });
  it("a window", () => {
    expect(u("elk applications open May 1 and close June 5")).toEqual({ k: "headsup", title: "Elk applications", opens: "2027-05-01", due: "2027-06-05" });
    expect(dueSaid("spring bear applications: January 15 to February 15", T)).toEqual({ title: "Spring bear applications", opens: "2027-01-15", due: "2027-02-15" });
    expect(dueSaid("spring bear applications run January 15 to February 15", "2027-01-28")).toEqual({ title: "Spring bear applications", opens: "2027-01-15", due: "2027-02-15" });
  });
  it("leaves everything else alone", () => {
    for (const s of ["work ends at 4 Friday", "school starts January 5", "dinner is due", "the furnace filter is 20x25x4", "camp is June 5 to June 9", "I'm off Friday to Monday", "call Dave Friday", "is the lease up June 1?"]) expect(dueSaid(s, T), s).toBeNull();
  });
  const pq = (s: string) => { const f = parseQuick(s, { today: T, weekStart: 1, projects: [], areas: [], contexts: [] }); return { title: f.title, when: f.fields.when ?? null, due: f.fields.due ?? null, time: f.fields.time ?? null, freq: (f.fields.repeat as { freq?: string } | undefined)?.freq ?? null }; };
  it("mornings are AM, nights are PM, and every morning is every day", () => {
    expect(pq("Read my Bible every morning at 5")).toEqual({ title: "Read my Bible", when: T, due: null, time: "05:00", freq: "day" });
    expect(pq("Take my vitamins every night at 9")).toEqual({ title: "Take my vitamins", when: T, due: null, time: "21:00", freq: "day" });
    expect(pq("Leave tomorrow morning at 6").time).toBe("06:00"); expect(pq("Salt the walks at 5").time).toBe("17:00"); expect(pq("Salt the walks at 5am every day").time).toBe("05:00");
    expect(pq("Call Dave tonight at 8").time).toBe("20:00"); expect(pq("Buy morning coffee at 3pm").time).toBe("15:00");
  });
});

describe("what he asks", () => {
  const r = (s: string) => { const a = aheadAsk(s, T); return a && [a.from, a.to, a.due]; };
  it("the stretch he means", () => {
    expect(r("what's coming up in the next 30 days?")).toEqual([T, "2027-01-28", false]); expect(r("what's due before June 10?")).toEqual([T, "2027-06-09", true]);
    expect(r("what do I have in June?")).toEqual(["2027-06-01", "2027-06-30", false]); expect(r("what's due this month?")).toEqual([T, "2026-12-31", true]);
    expect(r("what do I have next month")).toEqual(["2027-01-01", "2027-01-31", false]); expect(r("any deadlines?")).toEqual([T, "2027-02-27", true]);
    expect(r("what's due in the next 2 weeks?")).toEqual([T, "2027-01-12", true]); expect(r("do we have anything on March 3?")).toEqual(["2027-03-03", "2027-03-03", false]);
    expect(rangeOf("what's due by the end of February", T)).toMatchObject({ to: "2027-02-28" });
  });
  it("not his", () => { for (const s of ["what bills are due?", "what's on my calendar?", "what do I have tomorrow?", "what's my week look like?", "when is the paper due?", "may I skip study?", "how much can we spend this month?", "when am I free next week?"]) expect(aheadAsk(s, T), s).toBeNull(); });
});

describe("the list", () => {
  const tk = (id: string, title: string, due: string, x: Partial<Task> = {}) => ({ id, title, due, when: null, status: "open", grocery: null, someday: false, createdAt: 1, ...x }) as unknown as Task;
  const ev = (id: string, day: string, title: string, start = "15:00") => ({ id: `${id}|${day}`, day, title, start, end: "16:00", all_day: false, rsvp: "accepted", calendar: "x", location: null, drive: null }) as never;
  const f: AheadFacts = {
    today: T, projects: [{ id: "p", name: "Deck rebuild", status: "active", deadline: "2027-01-10", createdAt: 1 } as never], marks: [],
    tasks: [tk("a", "Church safety form", "2027-01-08"), tk("b", "Old thing", "2026-12-24"), tk("c", "Milk", "2026-12-30", { grocery: { cat: "x", store: null } }), tk("d", "Elk tag", "2027-06-05")],
    dates: [{ id: "k", who: "Dad", what: "birthday", md: "01-05", year: 1960, made: 1 }], bills: [{ id: "r", name: "Rent", amount: 1700, date: "2027-01-01", paid: false }, { id: "x", name: "Water", amount: 60, date: "2027-01-02", paid: true }],
    events: [ev("s1", "2026-12-30", "Staff meeting"), ev("s2", "2027-01-06", "Staff meeting"), ev("s3", "2027-01-13", "Staff meeting"), ev("j", "2027-01-14", "Jon's wedding"), ev("h", "2027-01-02", "Family · held")],
  };
  it("everything with a day, past due first; his weekly meetings and Perch's own holds left out", () => {
    expect(aheadList(f).map((x) => x.title)).toEqual(["Old thing", "Rent", "Dad's birthday", "Church safety form", "Deck rebuild", "Jon's wedding"]);
    expect(aheadList(f, "2027-06-01", "2027-06-30").map((x) => x.title)).toEqual(["Elk tag"]);
  });
  it("a window sits on the day it opens, then speaks, then counts to the close", () => {
    const w: AheadFacts = { ...f, projects: [], dates: [], bills: [], events: [], tasks: [tk("w", "Bear application", "2027-02-15", { opens: "2027-01-15" })] };
    expect(aheadList(w).map((x) => [x.title, x.day, x.live])).toEqual([["Bear application", "2027-01-15", null]]); expect(aheadAnswer({ from: T, to: "2027-01-28", due: false, label: "the next 30 days" }, aheadList(w), T, null).text).toMatch(/Fri, Jan 15: Bear application opens\./);
    const o = aheadList({ ...w, today: "2027-01-15" }); expect(o.map((x) => [x.day, x.live?.opens])).toEqual([["2027-02-15", true]]);
  });
  it("what speaks up today", () => { expect(speaking(aheadList(f)).map((x) => [x.title, x.live!.step])).toEqual([["Old thing", -1], ["Church safety form", 14], ["Deck rebuild", 14]]); expect(upWords(aheadList(f)[3], T)).toBe("Church safety form is due Friday, Jan 8, 10 days away"); expect(upWords(aheadList(f)[0], T)).toBe("Old thing was due Thursday"); });
  it("the answer, a line a day", () => {
    const a = aheadAnswer({ from: T, to: "2027-01-28", due: false, label: "the next 30 days" }, aheadList(f), T, "2027-01-14").text;
    expect(a).toBe("The next 30 days:\nPast due: Old thing.\nFri, Jan 1: Rent, $1,700.\nTue, Jan 5: Dad's birthday.\nFri, Jan 8: Church safety form (due).\nSun, Jan 10: Deck rebuild (due).\nThu, Jan 14: Jon's wedding at 3 PM.\nI can see your calendar through Jan 14.");
    expect(aheadAnswer({ from: "2027-03-01", to: "2027-03-31", due: true, label: "March" }, [], T, null).text).toBe("Nothing due in March that I know of.");
  });
  it("the first dates are real days, still ahead, and say when they're last year's", () => { for (const d of FIRST_DATES) { expect(d.due > T).toBe(true); expect(!d.opens || d.opens < d.due).toBe(true); if (/mt|ut/.test(d.key)) expect(d.why).toMatch(/Check 2027/); } });
});
