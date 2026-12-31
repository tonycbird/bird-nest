import { describe, expect, it } from "vitest";
import { understand, resolveTime, billMatch, preview, dayRef } from "../src/lib/talk-words";

const today = "2026-12-10"; // a Thursday
const c = { today, bills: ["Chase Card", "T-Mobile", "Avista", "Rent"] };
const u = (s: string) => understand(s, c);

describe("Talk to Nest: what he means", () => {
  it("tasks, the way Quick add took them", () => {
    expect(u("Call Dave back")).toEqual({ k: "task", text: "Call Dave back", sure: true });
    expect(u("Call Smith ~15m")).toMatchObject({ k: "task", sure: true });
    expect(u("Pick up costumes tomorrow 5-5:30")).toMatchObject({ k: "task", text: "Pick up costumes tomorrow 5-5:30" });
    expect(u("remind me to call mom tomorrow")).toEqual({ k: "task", text: "Call mom tomorrow", sure: true, remind: true });
    expect(u("Gutters at the Smiths")).toMatchObject({ k: "task", sure: false });
    expect(u("add drill bits to my list")).toEqual({ k: "task", text: "Drill bits", sure: true });
  });
  it("moves a block, with or without AM/PM", () => {
    expect(u("Push study to 8:30")).toEqual({ k: "move", day: today, what: "study", to: { h: 8, m: 30, ap: null } });
    expect(u("study at 9 tonight")).toEqual({ k: "move", day: today, what: "study", to: { h: 9, m: 0, ap: "pm" } });
    expect(u("move the gym to 6 tomorrow")).toEqual({ k: "move", day: "2026-12-11", what: "gym", to: { h: 6, m: 0, ap: null } });
    expect(u("push study back an hour")).toEqual({ k: "move", day: today, what: "study", by: 60 });
    expect(u("move wind down up 30 minutes")).toEqual({ k: "move", day: today, what: "wind down", by: -30 });
    expect(u("move staff meeting prep to 2pm")).toMatchObject({ k: "move", what: "staff meeting prep", to: { h: 2, m: 0, ap: "pm" } });
    expect(resolveTime({ h: 8, m: 30, ap: null }, 19 * 60 + 30)).toBe(20 * 60 + 30);
    expect(resolveTime({ h: 6, m: 0, ap: null }, 5 * 60 + 40)).toBe(6 * 60);
    expect(resolveTime({ h: 20, m: 15, ap: null }, 0)).toBe(20 * 60 + 15);
  });
  it("skips, days and his usual week", () => {
    expect(u("Skip the gym today")).toEqual({ k: "skip", day: today, what: "gym" });
    expect(u("no study tonight")).toEqual({ k: "skip", day: today, what: "study" });
    expect(u("I'm off tomorrow")).toEqual({ k: "day", day: "2026-12-11", kind: "off" });
    expect(u("Friday is a handyman day")).toEqual({ k: "day", day: "2026-12-11", kind: "handyman" });
    expect(u("Monday is back to normal")).toEqual({ k: "day", day: "2026-12-14", kind: "usual" });
    expect(u("no study on fridays")).toEqual({ k: "weekly_off", dow: 5, what: "study" });
    expect(dayRef("next thursday", today).day).toBe("2026-12-17");
    expect(dayRef("on thursday", today).day).toBe(today);
  });
  it("workouts and steps", () => {
    expect(u("turn off workouts")).toEqual({ k: "workouts", on: false });
    expect(u("I don't want workouts")).toEqual({ k: "workouts", on: false });
    expect(u("workouts on")).toEqual({ k: "workouts", on: true });
    expect(u("hide the steps")).toEqual({ k: "steps", on: false });
    expect(u("show steps again")).toEqual({ k: "steps", on: true });
  });
  it("questions it answers itself", () => {
    expect(u("What's next?")).toEqual({ k: "ask", q: "next", day: today });
    expect(u("when do I leave?")).toMatchObject({ k: "ask", q: "leave" });
    expect(u("How's tomorrow look?")).toEqual({ k: "ask", q: "tomorrow", day: "2026-12-11" });
    expect(u("How's tomorrow?")).toEqual({ k: "ask", q: "tomorrow", day: "2026-12-11" });
    expect(u("what's saturday looking like")).toEqual({ k: "ask", q: "tomorrow", day: "2026-12-12" });
    expect(u("what do I have today")).toEqual({ k: "ask", q: "today", day: today });
    expect(u("any bills due?")).toMatchObject({ k: "ask", q: "bills" });
    expect(u("bills")).toMatchObject({ k: "ask", q: "bills" });
    expect(u("When am I free tomorrow?")).toEqual({ k: "ask", q: "free", day: "2026-12-11" });
    expect(u("any meetings tomorrow?")).toEqual({ k: "ask", q: "meetings", day: "2026-12-11" });
  });
  it("bills by name", () => {
    expect(u("paid chase")).toEqual({ k: "paid", bill: "Chase Card" });
    expect(u("T-Mobile is paid")).toEqual({ k: "paid", bill: "T-Mobile" });
    expect(u("tmobile is $92 this month")).toEqual({ k: "bill_amount", bill: "T-Mobile", amount: 92 });
    expect(billMatch("avista bill", c.bills)).toBe("Avista");
    expect(billMatch("netflix", c.bills)).toBeNull();
  });
  it("everything else goes to Claude", () => {
    expect(u("Can you move study after family time tomorrow?")).toMatchObject({ k: "claude" });
    expect(u("Can you move my dentist appointment to next week?")).toMatchObject({ k: "moveday", what: "dentist appointment", raw: "Can you move my dentist appointment to next week?" }); // the phone tries first (Dec 29)
    expect(u("What's the weather tomorrow?")).toMatchObject({ k: "ask", q: "weather" }); // the phone has the forecast (Dec 26)
    expect(u("I feel like this week is too full, what should I drop?")).toMatchObject({ k: "claude" });
    expect(u("thanks")).toEqual({ k: "thanks" });
    expect(u("help")).toEqual({ k: "help" });
    expect(u("Hey Nest")).toEqual({ k: "hello" });
  });
  it("says what it will do before he sends", () => {
    expect(preview(u("I'm off tomorrow"), today)).toBe("Makes tomorrow a day off");
    expect(preview(u("Skip the gym today"), today)).toBe("Skips gym · today");
    expect(preview(u("Call Dave"), today, ["Tomorrow"])).toBe("Adds a task · Tomorrow");
    expect(preview(u("Can you look at my week?"), today)).toBe("Goes to Claude");
  });
});
