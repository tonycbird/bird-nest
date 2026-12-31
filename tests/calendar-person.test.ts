import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { planOf, whoOf, withTime, isPlanTitle } from "../src/lib/plan-words";
import { preview, understand } from "../src/lib/talk-words";
import { suggestDays, weekStart, planWeekDue, type DayInfo } from "../src/screens/PlanWeek";
import { shutdownBuzzes } from "../src/lib/buzz";
import { defaultWeek } from "../src/lib/week";

/* Dec 11: "I would love to be a calendar person but I am not." Things never got on his calendar, he didn't look at
   it, and scheduling with people was hard. Plans he says go on his Google Calendar, Sunday is Plan your week. */
const FRI = "2026-12-11";
const store = new Map<string, string>();
beforeAll(() => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("navigator", { onLine: false, userAgent: "test" });
});

describe("a plan, not a task", () => {
  it("coffee with Marty Friday 3:30 at Java", () => {
    // "Friday", said on a Friday, is next week's (Dec 29): he'd have said "today".
    expect(planOf("coffee with Marty Friday 3:30 at Java", FRI)).toEqual({ title: "Coffee with Marty", day: "2026-12-18", start: "15:30", end: "16:30", place: "Java", who: "Marty" });
    expect(planOf("coffee with Marty today 3:30 at Java", FRI)).toMatchObject({ day: FRI, start: "15:30", place: "Java" });
  });
  it("appointments, meals, times of day", () => {
    expect(planOf("dentist Thursday at 3", FRI)).toMatchObject({ title: "Dentist", day: "2026-12-17", start: "15:00", end: "16:00", who: null });
    expect(planOf("lunch with abby tomorrow at noon", FRI)).toMatchObject({ title: "Lunch with Abby", start: "12:00", who: null });
    expect(planOf("dinner with the Harpers Saturday at 6", FRI)).toMatchObject({ start: "18:00", end: "20:00", who: null });
    expect(planOf("breakfast with dad sunday 7", FRI)).toMatchObject({ title: "Breakfast with Dad", day: "2026-12-13", start: "07:00" });
    expect(planOf("Abby's dentist appointment Dec 18 10am", FRI)).toMatchObject({ day: "2026-12-18", start: "10:00" });
    expect(planOf("staff meeting tomorrow from 9 to 10:30", FRI)).toMatchObject({ start: "09:00", end: "10:30" });
    expect(planOf("put Greek exam on my calendar Monday 7pm", FRI)).toMatchObject({ title: "Greek exam", day: "2026-12-14", start: "19:00" });
  });
  it("a plan with no time yet asks for it; a bare time answers", () => {
    const p = planOf("dinner with the Harpers Saturday", FRI)!;
    expect(p.start).toBeNull();
    expect(withTime(p, "6:30")).toMatchObject({ start: "18:30", end: "20:30" });
    expect(withTime(p, "sounds good")).toBeNull();
  });
  it("tasks stay tasks, questions stay questions", () => {
    expect(planOf("call Dave tomorrow at 3", FRI)).toBeNull();
    expect(planOf("pick up the kids at 3 tomorrow", FRI)).toBeNull();
    expect(planOf("remind me to call the dentist tomorrow", FRI)).toBeNull();
    expect(planOf("When am I free Thursday?", FRI)).toBeNull();
    expect(planOf("move coffee with Marty to 4", FRI)).toBeNull();
  });
  it("in Talk: what it will do, said first", () => {
    const i = understand("coffee with Marty Friday 3:30", { today: FRI });
    expect(i.k).toBe("plan");
    expect(preview(i, FRI)).toBe("Adds to your calendar · Friday, Dec 18 3:30 PM");
    expect(understand("Call Dave tomorrow at 3", { today: FRI }).k).toBe("task");
    expect(understand("plan my week", { today: FRI }).k).toBe("planweek");
    expect(understand("Can we plan the week?", { today: FRI }).k).toBe("planweek");
    expect(understand("When am I free Thursday?", { today: FRI })).toMatchObject({ k: "ask", q: "free" });
  });
  it("dump items: a plan by its words; who it's with", () => {
    expect(isPlanTitle("Coffee with Marty")).toBe(true);
    expect(isPlanTitle("Do the floors in the lobby")).toBe(false);
    expect(whoOf("Lunch with Marty")).toBe("Marty");
    expect(whoOf("Lunch with Abby")).toBeNull(); // nobody texts his wife to confirm lunch
    expect(whoOf("Dinner with the Harpers")).toBeNull();
  });
});

describe("Plan your week", () => {
  const days: DayInfo[] = [
    { day: "2026-12-14", kind: "off", shape: "Day off", study: true },
    { day: "2026-12-15", kind: "handyman", shape: "Handyman day", study: true },
    { day: "2026-12-16", kind: "work", shape: "Work 8–4:30", study: true },
    { day: "2026-12-17", kind: "work", shape: "Work 8–4:30", study: true },
    { day: "2026-12-18", kind: "work", shape: "Work 11–5", study: true },
    { day: "2026-12-19", kind: "work", shape: "Work 2–8", study: false },
    { day: "2026-12-20", kind: "work", shape: "Work 6:30–5", study: false },
  ];
  it("work things on work days, home on days off, never past due, three a day at most", () => {
    const tasks = [
      ...Array.from({ length: 4 }, (_, i) => ({ id: "w" + i, lane: "work" as const, due: null })),
      { id: "h", lane: "home" as const, due: null },
      { id: "j", lane: "handyman" as const, due: null },
      { id: "s", lane: "study" as const, due: null },
      { id: "d", lane: "work" as const, due: "2026-12-16" },
    ];
    const m = suggestDays(tasks, days);
    expect(["w0", "w1", "w2"].map((x) => m.get(x))).toEqual(["2026-12-16", "2026-12-16", "2026-12-16"]);
    expect(m.get("w3")).toBe("2026-12-17");
    expect(m.get("h")).toBe("2026-12-14");
    expect(m.get("j")).toBe("2026-12-15");
    expect(m.get("s")).toBe("2026-12-14");
    expect(m.get("d")! <= "2026-12-16").toBe(true);
  });
  it("Sunday evening plans from Monday; Monday morning from today; offered until done", () => {
    expect(weekStart("2026-12-13", 19 * 60)).toBe("2026-12-14");
    expect(weekStart("2026-12-14", 7 * 60)).toBe("2026-12-14");
    expect(planWeekDue("2026-12-13", 15 * 60)).toBe(false);
    expect(planWeekDue("2026-12-13", 17 * 60)).toBe(true);
    expect(planWeekDue("2026-12-15", 9 * 60)).toBe(false);
    localStorage.setItem("nest:week-planned", "2026-12-14");
    expect(planWeekDue("2026-12-14", 8 * 60)).toBe(false);
  });
  it("Sunday's shutdown buzz is Plan your week", () => {
    const b = shutdownBuzzes({}, "2026-12-13", Date.parse("2026-12-13T12:00:00Z"), 7, defaultWeek());
    const sun = b.find((x) => x.id === "shutdown:2026-12-13")!;
    expect(sun).toMatchObject({ title: "Plan your week", url: "/?open=week" });
    expect(b.find((x) => x.id === "shutdown:2026-12-16")!.title).toBe("Close the day");
  });
});
