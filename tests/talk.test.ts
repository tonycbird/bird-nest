import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { loadDay } from "../src/lib/river";
import { fillWeek, weekKeyOf } from "../src/lib/week";
import { addBlock } from "../src/lib/river";
import { dayPrefs } from "../src/lib/autofill";
import { focusNow, setFocus } from "../src/lib/focus";
import { setSetting } from "../src/lib/settings";
import { checkWords, clearThread, fromAct, nextCheck, receive, say, tapChip, threadNow, undoFor, whenLabel } from "../src/lib/talk";

const TODAY = "2026-12-10", TOM = "2026-12-11"; // Thursday, Friday
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T01:00:00Z")); }); // Thu 5:00 PM Pacific
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => { await db.delete(); await db.open(); clearThread(); setFocus({ lighter: true }); });

const byKey = async (day: string, key: string) => (await loadDay(day)).find((b) => !b.deleted_at && weekKeyOf(b) === key)!;

describe("Talk to Nest does everyday things itself", () => {
  it("adds a task, with Undo", async () => {
    const r = await say("Call Dave tomorrow", { defaults: { when: TODAY } });
    expect(r.reply.text).toBe("Added: Call Dave · Tomorrow.");
    const t = (await db.tasks.toArray()).find((x) => x.title === "Call Dave")!;
    expect(t.when).toBe(TOM);
    await undoFor(r.reply.id)!();
    expect(await db.tasks.get(t.id)).toBeUndefined(); // in Trash
  });

  it("moves study, says what changed and what it now overlaps, and undoes", async () => {
    await fillWeek(TODAY, null);
    expect((await say("study at 7:30 tonight")).reply.text).toBe("Study is on tonight at 7:30 PM."); await say("wind down at 9");
    const r = await say("push study to 8:30");
    expect(r.reply.text).toBe("Study is at 8:30 PM tonight now (was 7:30). It overlaps Wind down.");
    expect(await byKey(TODAY, "study")).toMatchObject({ start: "20:30", end: "21:15" });
    await tapChip(r.reply.id, { label: "Undo", act: "undo" });
    expect(await byKey(TODAY, "study")).toMatchObject({ start: "19:30", end: "20:15" });
    expect(threadNow().at(-1)?.text).toBe("Changed back.");
  });

  it("pushes a block back by an hour", async () => {
    await fillWeek(TODAY, null);
    expect((await say("push wind down back 30 minutes")).reply.text).toBe("Wind down isn't on tonight."); // an extra he hadn't said yes to
    await say("wind down at 8:30 tonight"); await say("push wind down back 30 minutes");
    expect(await byKey(TODAY, "wind")).toMatchObject({ start: "21:00", end: "21:30" });
  });

  it("skips the workout, gently", async () => {
    await addBlock({ day: TODAY, start: "06:00", end: "07:00", kind: "body", icon: "lift", title: "Shoulders & Abs", steps: [{ label: "Warm up" }], source_type: "workout", source_id: TODAY + "|main" });
    const r = await say("skip the gym today");
    expect(r.reply.text).toBe("Skipped the gym today. Rest counts too.");
    expect((await loadDay(TODAY)).find((b) => b.title === "Shoulders & Abs")?.status).toBe("skipped");
  });

  it("makes tomorrow a day off", async () => {
    await fillWeek(TOM, null);
    const r = await say("I'm off tomorrow");
    expect(r.reply.text).toBe("Tomorrow is a day off now. I kept anything you'd already started.");
    expect((await loadDay(TOM)).filter((b) => !b.deleted_at).some((b) => b.title === "Day off")).toBe(true);
    expect((await loadDay(TOM)).filter((b) => !b.deleted_at).some((b) => b.title === "Work")).toBe(false);
  });

  it("turns workouts off and takes the untouched ones off the River", async () => {
    await setSetting("day", { workout: true }); // he'd switched them on (they're off until he does, Dec 30)
    await addBlock({ day: TOM, start: "06:00", end: "07:00", kind: "body", icon: "lift", title: "Legs", steps: [{ label: "Squat" }], source_type: "workout", source_id: TOM + "|main" });
    const r = await say("turn off workouts");
    expect(r.reply.text).toBe("Workouts are off. I took them off today and tomorrow. Say “workouts on” any time.");
    expect((await dayPrefs()).workout).toBe(false);
    const legs = async () => (await db.blocks.where("day").equals(TOM).toArray()).find((b) => b.title === "Legs");
    expect((await legs())?.deleted_at).toBeTruthy();
    await undoFor(r.reply.id)!();
    expect((await dayPrefs()).workout).toBe(true);
    expect((await legs())?.deleted_at).toBeFalsy();
  });

  it("lighter days: quiet blocks without steps, and steps back when he asks", async () => {
    await fillWeek(TODAY, null, undefined, ["study"]);
    expect((await byKey(TODAY, "study")).steps).toHaveLength(0);
    await say("show the steps");
    expect(focusNow().lighter).toBe(false);
    expect((await byKey(TODAY, "study")).steps.map((s) => s.label)).toEqual(["Open this week's lesson", "Read", "Write 3 notes"]);
    await say("hide steps");
    expect((await byKey(TODAY, "study")).steps).toHaveLength(0);
  });

  it("answers what's next and what's left", async () => {
    await fillWeek(TODAY, null);
    expect((await say("what's next?")).reply.text).toBe("Home · Abby + baby is now, until 7:00. Then it's open.");
    expect((await say("what do I have today?")).reply.text).toBe("Still ahead today: Home · Abby + baby at 5:00.");
  });

  it("anything else waits for Claude (signed out here: says so, offers a task)", async () => {
    const r = await say("Can you find time to call my dad this week?");
    expect(r.intent.k).toBe("claude");
    expect(r.reply.chips?.map((c) => c.label)).toEqual(["Make it a task instead"]);
  });
});

describe("Claude's side", () => {
  it("an answer with a change waits for Do it, then does it (with Undo)", async () => {
    await fillWeek(TOM, null, undefined, ["study"]);
    const r = await say("Can you move study after family time tomorrow?");
    expect(r.intent.k).toBe("claude");
    expect(receive({ id: "x1", said: "Can you move study after family time tomorrow?", reply: "I can move Study to 7:30 tomorrow.", act: [{ type: "move", day: TOM, block: "study", start: "19:45" }, { type: "nope" }], replied_at: new Date().toISOString() })).toBe(true);
    expect(receive({ id: "x1", said: "x", reply: "again", act: null, replied_at: new Date().toISOString() })).toBe(false);
    const m = threadNow().at(-1)!;
    expect(m).toMatchObject({ from: "claude", text: "I can move Study to 7:30 tomorrow.", unread: true });
    expect(m.chips?.map((c) => c.label)).toEqual(["Do it", "No thanks"]);
    expect(await byKey(TOM, "study")).toMatchObject({ start: "19:30" }); // nothing yet
    await tapChip(m.id, m.chips![0]);
    expect(await byKey(TOM, "study")).toMatchObject({ start: "19:45", end: "20:30" });
    const done = threadNow().at(-1)!;
    expect(done.text).toBe("Study is on tomorrow at 7:45 PM.");
    await tapChip(done.id, done.chips![0]);
    expect(await byKey(TOM, "study")).toMatchObject({ start: "19:30" });
  });
  it("a bill by name: what's due, and paid", async () => {
    await db.budget.put({ id: "bill:chase", kind: "bill", type: "expense", name: "Chase Card", amount: 85, dueDay: 12, categoryId: "debt", updated_at: "x" });
    await db.budget.put({ id: "bill:tmo", kind: "bill", type: "expense", name: "T-Mobile", amount: 120, dueDay: 4, categoryId: "phone", updated_at: "x" });
    expect((await say("any bills due?")).reply.text).toBe("Late: T-Mobile $120 Fri 4. Coming up: Chase Card $85 Sat 12. Say \u201cpaid\u201d and the name when one's done.");
    const r = await say("paid chase");
    expect(r.reply.text).toBe("Marked Chase Card paid. One less thing.");
    expect((await say("paid chase")).reply.text).toBe("Chase Card is already marked paid for this month.");
    expect((await say("tmobile is $92")).reply.text).toBe("T-Mobile is $92 now (was $120).");
  });
  it("knows when Claude looks next", () => {
    expect(nextCheck(TODAY, 17 * 60)).toEqual({ day: TODAY, at: 20 * 60 + 40 });
    expect(checkWords(TODAY, 11 * 60)).toBe("at the 1:10 check");
    expect(checkWords(TODAY, 21 * 60)).toBe("first thing in the morning");
    expect(checkWords("2026-12-12", 17 * 60)).toBe("at the 8:40 check tonight"); // Saturday: no daytime checks
  });
  it("says a task's day from Nest's own today, whatever zone the device is in", () => {
    expect([whenLabel(TODAY, TODAY), whenLabel(TOM, TODAY), whenLabel("2026-12-14", TODAY), whenLabel("2026-12-24", TODAY), whenLabel("2027-01-02", TODAY)])
      .toEqual(["today", "Tomorrow", "Mon", "Dec 24", "Jan 2"]);
  });
  it("takes only changes the phone knows", () => {
    expect(fromAct({ type: "move", day: TOM, block: "Study", start: "19:00" })).toEqual({ k: "move", day: TOM, what: "study", to: { h: 19, m: 0, ap: "pm" } });
    expect(fromAct({ type: "task", title: "Call dad", when: "2026-12-12" })).toEqual({ k: "task", text: "Call dad Dec 12", sure: true });
    expect(fromAct({ type: "delete_everything" })).toBeNull();
    expect(fromAct({ type: "day", day: TOM, kind: "vacation" })).toBeNull();
  });
});
