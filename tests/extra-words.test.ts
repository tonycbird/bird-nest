/* His extras, said out loud (Dec 30). A phrase on the left, what Perch hears on the right. */
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { extraNamed, extraSaid, partIn, stretchMove, twoExtras } from "../src/lib/extra-words";
import { understand } from "../src/lib/talk-words";
import { pieces } from "../src/head/dump-sort";
import { clearThread, say, tapChip } from "../src/lib/talk";
import { dayPrefs } from "../src/lib/autofill";
import { autoDays, loadExtras, takeExtra } from "../src/lib/extras";
import { fillWeek, loadWeek } from "../src/lib/week";
import { loadDay } from "../src/lib/river";
import { devoRead } from "../src/lib/morning";
import * as H from "../src/head/store";

const T = "2026-12-30", TOM = "2026-12-31", MINE = [{ key: "study", title: "Study" }, { key: "x:1", title: "Walk with Abby" }]; // Wednesday
const c = (nowMin = 420) => ({ today: T, nowMin, extras: MINE });
const h = (s: string, n?: number) => { const x = extraSaid(s, c(n)); if (!x) return null; const at = "at" in x && x.at ? (typeof x.at === "string" ? x.at : `${x.at.h}${x.at.m ? `:${x.at.m}` : ""}${x.at.ap ?? ""}`) : ""; return [x.do, "key" in x ? x.key : "", "day" in x ? x.day.slice(5) : "dows" in x ? x.dows.join("") : "", at, "part" in x ? x.part ?? "" : "", "on" in x ? String(x.on) : "", "more" in x ? x.more!.map((d) => d.slice(5)).join("+") : "", "from" in x ? `from ${x.from!.slice(5)}` : ""].filter(Boolean).join(" "); };

describe("what he says", () => {
  const YES: [string, string][] = [
    ["study tonight", "add study 12-30 evening"], ["I'll study tonight", "add study 12-30 evening"], ["let's study tonight", "add study 12-30 evening"], ["put study on tonight", "add study 12-30 evening"], ["homework tonight", "add study 12-30 evening"],
    ["gym tomorrow", "add gym 12-31"], ["I'm going to the gym tomorrow", "add gym 12-31"], ["I want to work out tomorrow morning", "add gym 12-31 morning"], ["gym tomorrow at 6", "add gym 12-31 6"], ["let's do the gym tomorrow", "add gym 12-31"], ["gym after work", "add gym 12-30 after"], ["gym Monday and Wednesday", "add gym 01-04 01-06"],
    ["devotional tomorrow", "add morning 12-31"], ["do my devotional tomorrow", "add morning 12-31"], ["I'll do my devotional tonight", "add morning 12-30 evening"], ["wind down tonight", "add wind 12-30 evening"], ["walk with Abby tonight", "add x:1 12-30 evening"], ["study", "add study 12-30"],
    ["move study to tomorrow", "add study 12-31 from 12-30"], ["save the gym for Friday", "add gym 01-01 from 12-30"],
    ["take study off tonight", "off study 12-30"], ["remove the gym from tomorrow", "off gym 12-31"],
    ["study every Tuesday", "every study 2"], ["study every Tuesday at 8", "every study 2 8"], ["put the gym on Mondays and Wednesdays", "every gym 13"], ["devotional every morning", "every morning 0123456"], ["I want to study every weeknight", "every study 12345"], ["study Monday, Tuesday and Thursday nights", "every study 124"],
    ["stop asking me about study", "ask study false"], ["don't ask me about the gym", "ask gym false"], ["ask me about the gym again", "ask gym true"],
    ["my day starts at 6", "wake 06:00"], ["I begin my day around 6am now", "wake 06:00"], ["I get up at 5:30 now", "wake 05:30"], ["my mornings start at 5", "wake 05:00"],
    ["lay out my day", "layout 12-30"], ["lay it all out for me", "layout 12-30"], ["plan my day", "layout 12-30"], ["organize tomorrow for me", "layout 12-31"], ["what extras can I add tomorrow?", "pick 12-31"],
  ];
  it.each(YES)("“%s”", (said, want) => expect(h(said)).toBe(want));
  /* The church has a gym too, and "study Greek" isn't just Study. */
  const NO = ["study Greek tonight", "study for the quiz tomorrow", "clean the gym tomorrow", "set up the gym tomorrow", "we have the gym Friday", "do we have the gym Friday?", "lock the gym tonight", "buy gym shoes", "fix the gym door", "mop the gym at 3", "the gym needs swept tonight", "I'm going to the gym", "I'm at the gym", "family devotions tonight", "devotions with the staff tomorrow",
    "I get up at 5 tomorrow", "wake me up at 6", "my shift starts at 6", "sort out the closet", "set up the stage", "plan the youth night", "is the gym open tomorrow?", "should I study tonight?", "I didn't study tonight", "no gym today", "lift the trailer tomorrow", "call Dave tomorrow", "lunch at noon", "arrange the chairs", "I went to the gym"];
  it.each(NO)("not “%s”", (said) => expect(h(said)).toBeNull());
  it("“in the morning”, said at seven, is today; said at night, tomorrow", () => { expect(h("gym in the morning", 420)).toBe("add gym 12-30 morning"); expect(h("gym in the morning", 21 * 60)).toBe("add gym 12-31 morning"); expect(h("study", 21 * 60 + 30)).toBe("add study 12-31"); });
  it("two at once, each on its own feet", () => { expect(twoExtras("study tonight and gym tomorrow", c())).toBe("study tonight and do gym tomorrow"); expect(twoExtras("study tonight and call Dave", c())).toBeNull(); });
  it("by name", () => { expect(["the gym", "my devotional", "walk with abby", "Study.", "the deck"].map((x) => extraNamed(x, MINE))).toEqual(["gym", "morning", "x:1", "study", null]); });
});

describe("one of his things, into a stretch", () => {
  const m = (s: string) => { const x = stretchMove(s, T); return x && `${x.what} | ${x.part} | ${x.day.slice(5)}`; };
  it("the ways he'd say it", () => {
    expect(m("do the garbage cans after work")).toBe("garbage cans | after | 12-30"); expect(m("move BambooHR to before work tomorrow")).toBe("bamboohr | before | 12-31"); expect(m("put the garbage cans at work")).toBe("garbage cans | work | 12-30");
    expect(m("leave the mopping for tonight")).toBe("mopping | evening | 12-30"); expect(m("save the filters for tomorrow afternoon")).toBe("filters | afternoon | 12-31"); expect(m("do the garbage cans anytime")).toBe("garbage cans | any | 12-30");
  });
  it("not a time, not “it”, not something else", () => { for (const s of ["move the meeting to 3 tonight", "do it tonight", "call Dave after work", "the garbage cans stink", "push everything to tonight"]) expect(m(s), s).toBeNull(); });
  it("part of the day in his words", () => expect(["tonight", "before work", "this afternoon", "whenever", "at 3"].map(partIn)).toEqual(["evening", "before", "afternoon", "any", null]));
});

describe("Talk does it", () => {
  const store = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  let now = "2026-12-30T14:02:00Z"; // Wednesday 6:02 AM
  beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); }); afterAll(() => { vi.useRealTimers(); });
  beforeEach(async () => { now = "2026-12-30T14:02:00Z"; vi.setSystemTime(new Date(now)); await db.delete(); await db.open(); clearThread(); await fillWeek(T, null); await fillWeek(TOM, null); });
  const on = async (d: string) => (await loadDay(d)).filter((b) => b.status === "open" && !/Work|Drive|Home/.test(b.title)).map((b) => `${b.loose ?? b.start} ${b.title}`);
  const reply = async (s: string) => (await say(s)).reply.text;
  it("a yes, its time, its stretch", async () => {
    expect(await reply("study tonight")).toBe("Study is on tonight."); expect(await on(T)).toEqual(["in Study"]);
    expect(await reply("study tonight")).toBe("Study is on tonight."); expect(await on(T)).toEqual(["in Study"]);
    expect(await reply("gym tomorrow at 6")).toBe("Gym is on tomorrow at 6 AM."); expect(await reply("devotional before work tomorrow")).toBe("Devotional is on tomorrow, before work."); expect((await on(TOM)).sort()).toEqual(["06:00 Gym", "in Devotional"]);
    expect(await reply("gym at 8:30 tomorrow")).toBe("Gym is at 8:30 AM tomorrow now (was 6:00). It overlaps Work.");
  });
  it("Undo takes back just that", async () => { await say("study tonight"); const r = await say("gym tomorrow"); await tapChip(r.reply.id, { label: "Undo", act: "undo" }); expect([await on(T), await on(TOM)]).toEqual([["in Study"], []]); });
  it("moved to tomorrow: tonight's goes, tomorrow's comes, one Undo for both", async () => {
    await say("study tonight"); const r = await say("move study to tomorrow"); expect(r.reply.text).toBe("Study is on tomorrow."); expect([await on(T), await on(TOM)]).toEqual([[], ["in Study"]]);
    await tapChip(r.reply.id, { label: "Undo", act: "undo" }); expect([await on(T), await on(TOM)]).toEqual([["in Study"], []]);
  });
  it("skipping what isn't on is a shrug, with one tap to put it on", async () => {
    const r = await say("skip the gym tomorrow"); expect(r.reply.text).toBe("Gym isn't on tomorrow. Nothing to skip."); await tapChip(r.reply.id, r.reply.chips![0]); expect(await on(TOM)).toEqual(["in Gym"]);
  });
  it("without asking, and back to asking", async () => {
    expect(await reply("devotional every morning")).toBe("Devotional is on every day now, without asking."); expect(autoDays(await loadWeek(), "morning").every(Boolean)).toBe(true);
    expect(await reply("no devotional on Sundays")).toMatch(/^No more Devotional on Sundays/); expect(autoDays(await loadWeek(), "morning")[0]).toBe(false);
    expect(await reply("no gym on Fridays")).toBe("Gym only goes on a Friday when you say yes.");
  });
  it("stop asking; ask again", async () => {
    expect(await reply("stop asking me about study")).toBe("Okay. I'll stop asking about study. It waits under the three dots."); expect((await loadExtras()).s.study.rest).toBe(true);
    expect(await reply("ask me about the gym again")).toBe("Okay. I'll ask about the gym the night before."); expect((await loadExtras()).s.gym.rest).toBe(false);
  });
  it("when his day starts", async () => { expect(await reply("my day starts at 5:30 now")).toBe("Your day starts at 5:30 AM now."); expect((await dayPrefs()).wake).toBe("05:30"); await say("undo that"); expect((await dayPrefs()).wake).toBe("06:00"); });
  it("did it, on today or not: it counts, and his book knows", async () => {
    expect(await reply("I read my devotional")).toBe("Devotional is done. Well done."); expect(devoRead(T)).toBe(true); expect((await loadDay(T)).find((b) => b.title === "Devotional")!.status).toBe("done");
    await say("undo that"); expect(devoRead(T)).toBe(false); expect((await loadDay(T)).some((b) => b.title === "Devotional")).toBe(false);
    expect(await reply("I worked out")).toBe("Gym is done. That counts.");
  });
  it("lays the day out, and one of his things into a stretch", async () => {
    await H.createTask({ title: "Clean all the garbage cans", when: T }); await H.createTask({ title: "Order furnace filters", when: T });
    expect(await reply("do the garbage cans after work")).toBe("Clean all the garbage cans: tonight."); expect(await on(T)).toEqual(["in Clean all the garbage cans"]);
    expect(await reply("lay out my day")).toBe("Laid out one thing for today. Move any of them."); expect((await on(T)).length).toBe(2);
    expect(await reply("put the garbage cans anytime")).toBe("Clean all the garbage cans: anytime today."); expect(await reply("move the garbage cans to before work tomorrow")).toBe("Clean all the garbage cans: before work, tomorrow.");
  });
  it("a thing he doesn't have yet is a new thing, tonight", async () => { expect(await reply("do the dishes tonight")).toMatch(/^Added: Do the dishes · /); expect((await db.tasks.toArray())[0]).toMatchObject({ title: "Do the dishes", when: T, tod: "evening" }); });
  it("“how's tomorrow?” at night offers the extras; good night does too", async () => {
    vi.setSystemTime(new Date("2026-12-31T04:00:00Z")); const r = await say("how's tomorrow?"); expect(r.reply.chips?.map((x) => x.label)).toEqual(["Add devotional", "Add study"]);
    await tapChip(r.reply.id, r.reply.chips![0]); expect(await on(TOM)).toEqual(["in Devotional"]); expect((await say("good night")).reply.chips?.map((x) => x.label)).toEqual(["Close the day first", "Add study"]);
  });
  it("in a dump, Perch does it; it isn't a task", async () => {
    const { doerFor } = await import("../src/lib/dump-do"), d = await doerFor(await H.loadData()); const r = d("study tonight"); expect(r && typeof r === "object" && "act" in r && r.act.k).toBe("extra");
    await takeExtra(T, "study", "06:00"); expect(understand("study tonight", { today: T, nowMin: 420 }, pieces).k).toBe("extra");
  });
});
