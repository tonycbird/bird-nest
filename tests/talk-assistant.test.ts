import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import { fillWeek } from "../src/lib/week";
import { loadDay } from "../src/lib/river";
import { clearThread, matchTasks, say, tapChip, threadNow } from "../src/lib/talk";
import { doneOf, durMin, remindOf, understand, waitingOf } from "../src/lib/talk-words";
import { taskBuzzes } from "../src/lib/buzz";
import { setPushPrefs } from "../src/lib/push";
import { oneFor } from "../src/lib/morning";
import { loadDays } from "../src/lib/days";
import { parseQuick } from "../src/head/ranges";
import { checkIns } from "../src/lib/badge";
import * as H from "../src/head/store";
import type { Task } from "../src/head/types";

/* Dec 26: 118 everyday things said to Talk. "Remind me at 5" never buzzed; "done with…", "undo that" and "close the day"
   became new tasks. Now Perch does them. */
const TODAY = "2026-12-29", TOM = "2026-12-30"; // Tuesday, Wednesday
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
const at = (utc: string) => vi.setSystemTime(new Date(utc));
beforeEach(async () => { at("2026-12-29T18:00:00Z"); await db.delete(); await db.open(); clearThread(); localStorageStub(); }); // Tue 10:00 AM Pacific
const store: Record<string, string> = {};
function localStorageStub() {
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
}
const tasks = () => db.tasks.toArray();
const open = async () => (await tasks()).filter((t) => t.status === "open");
const u = (t: string) => understand(t, { today: TODAY, bills: ["Power"] });

describe("what he means", () => {
  it("reminders, however he puts the time", () => {
    expect(u("remind me in 20 minutes to check the oven")).toEqual({ k: "remind", text: "Check the oven", inMin: 20 });
    expect(u("Remind me to lock the gym in 45 minutes.")).toEqual({ k: "remind", text: "Lock the gym", inMin: 45 });
    expect(u("remind me in half an hour to flip the meat")).toMatchObject({ inMin: 30 });
    expect(u("remind me tomorrow at 5 am to salt the walks")).toEqual({ k: "task", text: "Salt the walks tomorrow at 5 AM", sure: true, remind: true });
    expect(u("remind me every monday to take out the trash")).toMatchObject({ k: "task", text: "Take out the trash every monday" });
    expect(u("remind me when I get to work to unlock the gym")).toEqual({ k: "remindAt", text: "Unlock the gym", place: "work" });
    expect(u("remind me when I'm off work to buy diapers")).toMatchObject({ place: "off" });
    expect(u("remind me when I get home to charge the drill")).toMatchObject({ place: "home" });
    expect(remindOf("remind me to call Dave")).toBe(null); // no time: a task, as always
    expect([durMin("2 hours"), durMin("an hour and a half"), durMin("a couple of hours"), durMin("ten minutes")]).toEqual([120, 90, 120, 10]);
  });
  it("things he finished, and things that only sound like it", () => {
    for (const [t, w] of [["done with the gym door", "gym door"], ["I finished the paper", "paper"], ["mark order filters done", "order filters"], ["check off order filters", "order filters"], ["the gym door is done", "gym door"], ["just finished cleaning the smoker", "cleaning the smoker"], ["I got the walks done", "walks"], ["I salted the walks", "salt walks"], ["called Dave", "call Dave"], ["we hung the lights", "hang lights"], ["I got the walks salted", "salt walks"], ["I set up the chairs", "set up chairs"]])
      expect(doneOf(t)?.what, t).toBe(w);
    for (const t of ["finish the paper", "mark the studs in the shed", "check the meat", "I didn't finish the paper", "I'm done", "it's done", "when the roof is done", "I'm almost done with the paper", "set up chairs", "order the filters", "I called Dave and he wants a quote", "I changed my mind"]) expect(doneOf(t), t).toBe(null);
  });
  it("runs the app by voice", () => {
    for (const t of ["undo", "undo that", "never mind", "scratch that"]) expect(u(t)).toEqual({ k: "undo" });
    for (const t of ["close the day", "let's close the day", "shut down", "end the day"]) expect(u(t)).toEqual({ k: "open", what: "shutdown" });
    for (const t of ["start my morning", "open my morning", "start my day"]) expect(u(t)).toEqual({ k: "open", what: "morning" });
    expect(u("empty my head")).toEqual({ k: "open", what: "dump" });
    expect(u("push everything to tomorrow")).toEqual({ k: "pushall", day: TOM });
    expect(u("move everything in the garage to the shed")).toMatchObject({ k: "task" });
    expect(u("close the day care gate")).toMatchObject({ k: "task" });
  });
  it("people who owe him something", () => {
    expect(waitingOf("Chris owes me a quote by Friday", TODAY)).toEqual({ who: "Chris", what: "a quote", by: "2027-01-01" });
    expect(waitingOf("waiting on tile from Home Depot", TODAY)).toEqual({ who: "Home Depot", what: "tile", by: null });
    expect(waitingOf("still waiting on Seth for the gym schedule", TODAY)).toMatchObject({ who: "Seth", what: "the gym schedule" });
    expect(u("who owes me?")).toMatchObject({ q: "waiting" });
  });
  it("looks back, looks ahead, and out the window", () => {
    expect(u("what did I get done today?")).toMatchObject({ q: "done", day: TODAY });
    expect(u("what did I get done this week")).toMatchObject({ q: "doneweek" });
    expect(u("what do I have this week")).toMatchObject({ q: "week" });
    expect(u("what bills are due this week")).toMatchObject({ q: "bills" });
    expect(u("is it going to snow tomorrow")).toMatchObject({ q: "weather", day: TOM });
    expect(u("my paper is due January 9")).toEqual({ k: "headsup", title: "Paper", due: "2027-01-09" });
  });
});

describe("a reminder reminds", () => {
  const T = (x: Partial<Task>): Task => ({ id: "a", title: "Salt the walks", notes: "", status: "open", when: TOM, time: "05:00", grocery: null, someday: false, ...x }) as Task;
  const now = new Date(`${TODAY}T10:00:00`).getTime();
  it("a task with a time buzzes at that time", () => {
    const [b, ...more] = taskBuzzes([T({})], TODAY, now);
    expect(more).toEqual([]);
    expect(b).toMatchObject({ id: "task:a", at: new Date(`${TOM}T05:00:00`).getTime(), title: "Salt the walks" });
  });
  it("nothing for done, past, untimed, someday, shopping, or far off", () => {
    expect(taskBuzzes([T({ status: "done" }), T({ when: TODAY, time: "09:00" }), T({ time: null }), T({ someday: true }), T({ grocery: { cat: "Dairy", store: null } }), T({ when: "2027-02-01" })], TODAY, now)).toEqual([]);
  });
  it("the soonest ones first, never more than the helper takes; his note is the message", () => {
    const many = Array.from({ length: 40 }, (_, i) => T({ id: `t${i}`, when: TOM, time: `${String(23 - (i % 18)).padStart(2, "0")}:00` }));
    const b = taskBuzzes(many, TODAY, now);
    expect(b.length).toBe(20);
    expect(b.every((x, i) => !i || x.at >= b[i - 1].at)).toBe(true);
    expect(taskBuzzes([T({ notes: "https://x.y\nBlue bucket by the door" })], TODAY, now)[0].body).toBe("Blue bucket by the door");
  });
  it("in 20 minutes; past midnight is tomorrow; when he gets to work", async () => {
    await say("remind me in 20 minutes to check the oven");
    expect((await open())[0]).toMatchObject({ title: "Check the oven", when: TODAY, time: "10:20" });
    at("2026-12-30T07:50:00Z"); // 11:50 PM
    await say("remind me in 20 minutes to check the smoker");
    expect((await open()).find((t) => t.title === "Check the smoker")).toMatchObject({ when: TOM, time: "00:10" });
    at("2026-12-30T04:00:00Z"); // Tue 8 PM: next work is Wednesday at 8
    const r = await say("remind me when I get to work to unlock the gym");
    expect((await open()).find((t) => t.title === "Unlock the gym")).toMatchObject({ when: TOM, time: "08:00" });
    expect(r.reply.text).toMatch(/8:00 AM/);
  });
  it("no clock time still gets one: 9:00, evening 7:00; plain tasks don't", async () => {
    await say("remind me tomorrow to call Dave"); await say("remind me tonight to text Abby"); await say("call Chris tomorrow");
    const by = Object.fromEntries((await open()).map((t) => [t.title, t.time]));
    expect(by).toEqual({ "Call Dave": "09:00", "Text Abby": "19:00", "Call Chris": null });
  });
  it("with Buzz off it says how to turn it on, never a promise it can't keep", async () => {
    expect((await say("remind me at 5 to salt the walks")).reply.text).toBe("Added: Salt the walks · today 5:00 PM. Turn on Buzz in Settings and I'll remind you.");
    setPushPrefs({ on: true });
    expect((await say("remind me at 6 to feed the dog")).reply.text).toBe("Added: Feed the dog · today 6:00 PM. I'll buzz you then.");
    expect((await say("remind me in 30 minutes to flip the meat")).reply.text).toBe("I'll buzz you at 10:30 AM: Flip the meat.");
    setPushPrefs({ on: false });
  });
  it("every Monday at 6 pm starts on Monday, not today", () => {
    const f = (t: string) => parseQuick(t, { weekStart: 1, projects: [], areas: [], contexts: [], today: TODAY }).fields;
    expect(f("take out the trash every monday at 6 pm")).toMatchObject({ when: "2027-01-04", time: "18:00" });
    expect(f("staff list every tuesday at 6 pm").when).toBe(TODAY);
    expect(f("meds at 9 pm every day").when).toBe(TODAY);
  });
});

describe("done, undone, moved", () => {
  const add = (title: string, x: Partial<Task> = {}) => { vi.setSystemTime(Date.now() + 1000); return H.createTask({ title, when: TODAY, ...x }); };
  it("checks off the right one, and undo that brings it back", async () => {
    const t = await add("Fix the gym door"); await add("Call Chris about the leak"); await add("Order furnace filters", { when: null });
    expect((await say("done with the gym door")).reply.text).toBe("Done: Fix the gym door.");
    expect((await db.tasks.get(t.id))!.status).toBe("done");
    expect((await say("undo that")).reply.text).toBe("Undone.");
    expect((await db.tasks.get(t.id))!.status).toBe("open");
    await say("I ordered the filters"); // the plain past is enough
    expect((await open()).some((x) => x.title === "Order furnace filters")).toBe(false);
    await say("undo");
    await say("mark order furnace filters done");
    expect((await open()).some((x) => x.title === "Order furnace filters")).toBe(false);
  });
  it("two that fit: it asks which", async () => {
    const a = await add("Call Chris about the leak"); await add("Call Chris about the quote");
    const r = await say("done with call Chris");
    expect(r.reply.text).toBe("Which one?");
    expect(r.reply.chips!.map((c) => c.label)).toEqual(["Call Chris about the leak", "Call Chris about the quote"]);
    await tapChip(r.reply.id, r.reply.chips![0]);
    expect((await db.tasks.get(a.id))!.status).toBe("done");
    expect((await open()).length).toBe(1);
  });
  it("not on the list: a win for tonight, not a new thing to do", async () => {
    const r = await say("I finished the trailer lights");
    expect(r.reply.text).toBe("That wasn't on your list, so I added it to today's wins: Finished the trailer lights.");
    expect(await open()).toEqual([]);
    expect((await say("what did I get done today?")).reply.text).toBe("1 thing today: Finished the trailer lights.");
    await say("undo"); // the win comes off again
    expect((await tasks()).filter((t) => t.status === "done")).toEqual([]);
  });
  it("his one thing by voice fills the ring", async () => {
    await say("my one thing is the gym door");
    expect(await oneFor(TODAY)).toMatchObject({ text: "The gym door", done: false });
    expect((await say("done with the gym door")).reply.text).toMatch(/That was your one thing/);
    expect((await oneFor(TODAY))!.done).toBe(true);
    expect((await loadDays())[TODAY].one).toBe(true);
    await say("undo that");
    expect((await oneFor(TODAY))!.done).toBe(false);
  });
  it("done with study: the block on Today", async () => {
    await fillWeek(TODAY, null);
    expect((await say("done with study")).reply.text).toBe("Study is done. Well done."); // it wasn't on today: he did it, so it counts
    expect((await loadDay(TODAY)).find((b) => b.title === "Study")!.status).toBe("done");
  });
  it("everything to tomorrow, and back", async () => {
    await add("One"); await add("Two", { when: "2026-12-27" }); await add("Later", { when: "2027-01-05" });
    expect((await say("push everything to tomorrow")).reply.text).toBe("Moved 2 things to tomorrow. Today's clear.");
    expect((await open()).filter((t) => t.when === TOM).length).toBe(2);
    await say("undo that");
    expect((await open()).map((t) => t.when).sort()).toEqual(["2026-12-27", TODAY, "2027-01-05"]);
  });
  it("nothing to undo says so", async () => expect((await say("undo that")).reply.text).toBe("Nothing to undo right now."));
  it("matching: today's first, small words ignored, no wild guesses", () => {
    const t = (title: string, when: string | null = null) => ({ id: title, title, when }) as Task;
    expect(matchTasks("the paper", [t("Finish the Greek paper"), t("Buy paper towels", TODAY)], TODAY)[0].t.title).toBe("Buy paper towels");
    expect(matchTasks("smoker", [t("Call Dave")], TODAY)).toEqual([]);
    expect(matchTasks("cleaning the smoker", [t("Clean the smoker")], TODAY)[0].score).toBe(1);
  });
});

describe("answers", () => {
  it("tomorrow and this week include his tasks", async () => {
    await fillWeek(TOM, null);
    for (const x of ["Check the meat", "Clean the smoker", "Wrap the gift", "Buy letters"]) { vi.setSystemTime(Date.now() + 1000); await H.createTask({ title: x, when: TOM }); }
    const t = (await say("what do I have tomorrow")).reply.text;
    expect(t).toMatch(/^Tomorrow: Work 8:00–4:30/);
    expect(t).toMatch(/4 to do: Check the meat, Clean the smoker, Wrap the gift and 1 more\.$/);
    expect((await say("what do I have this week")).reply.text).toBe("Tomorrow: 4 to do.");
  });
  it("Chris owes me a quote: asked about, brought up on the day", async () => {
    expect((await say("Chris owes me a quote by Friday")).reply.text).toBe("Waiting on Chris: quote. I'll bring it up Friday when you close the day.");
    expect((await say("what am I waiting on?")).reply.text).toBe("One thing: Chris for Quote (check in Fri).");
    const all = await tasks();
    expect(checkIns(all, TODAY)).toEqual([]);
    expect(checkIns(all, "2027-01-01").length).toBe(1);
    expect((await say("what do I have today")).reply.text).not.toMatch(/Quote/); // it isn't his to do
  });
  it("the last word is always Perch's", () => expect(threadNow().at(-1)?.who ?? "nest").toBe("nest"));
});

describe("asking about his own things (Dec 26, later)", () => {
  const ev = (id: string, day: string, start: string, title: string, location: string | null = null) => db.calendar.put({ id, day, start, end: null, title, all_day: false, calendar: "anthony@theheart.online", rsvp: "accepted", location });
  it("when and where, from his calendar first, then his tasks", async () => {
    await ev("a", TOM, "09:00", "Staff meeting", "Post Falls campus"); await ev("b", "2027-01-02", "10:00", "Security team training");
    expect((await say("where's the staff meeting?")).reply.text).toBe("Staff meeting: Tomorrow at 9:00 AM, Post Falls campus.");
    expect((await say("when's my next meeting?")).reply.text).toBe("Staff meeting: Tomorrow at 9:00 AM, Post Falls campus.");
    expect((await say("when is the security training?")).reply.text).toBe("Security team training: Sat at 10:00 AM.");
    await H.createTask({ title: "Greek paper", due: "2027-01-09" });
    expect((await say("when is the paper due?")).reply.text).toBe("Greek paper: due Jan 9.");
  });
  it("is it done?", async () => {
    const t = await H.createTask({ title: "Fix the gym door", when: TOM });
    const r = await say("is the gym door done?");
    expect(r.reply.text).toBe("Not yet. Fix the gym door is on Tomorrow.");
    await tapChip(r.reply.id, r.reply.chips![0]);
    expect((await db.tasks.get(t.id))!.status).toBe("done");
    expect((await say("did I finish the gym door")).reply.text).toBe("Yes. You checked off Fix the gym door today.");
  });
  it("when did I last…: from what he checked off", async () => {
    await say("I changed the PF filters yesterday");
    expect((await say("when did I last change the PF filters?")).reply.text).toBe("Yesterday: you checked off “Changed the PF filters”.");
    at("2027-02-20T18:00:00Z");
    expect((await say("when did I last change the filters at PF?")).reply.text).toMatch(/^8 weeks ago, Dec 28, 2026: |^8 weeks ago, Dec 28: /);
  });
  it("work, the next day off, the clock", async () => {
    expect((await say("what time do I work tomorrow?")).reply.text).toBe("Tomorrow: 8:00–4:30.");
    expect((await say("when do I work?")).reply.text).toBe("You're off today. Next is tomorrow: 8:00–4:30.");
    expect((await say("when's my next day off")).reply.text).toBe("Mon is your next day off.".replace("Mon", "Monday"));
    expect((await say("what time is it")).reply.text).toBe("It's 10:00 AM.");
  });
  it("Perch remembers, through Talk", async () => {
    expect((await say("remember the PF furnace filter is 20x25x4")).reply.text).toBe("Got it. I'll remember: The PF furnace filter is 20x25x4.");
    expect((await say("what size is the furnace filter at PF?")).reply.text).toBe("The PF furnace filter is 20x25x4.");
    expect((await say("the PF furnace filter is 20x25x5")).reply.text).toBe("Updated: The PF furnace filter is 20x25x5. Before, you'd told me: the PF furnace filter is 20x25x4.");
    await say("undo that");
    expect((await say("PF furnace filter size")).reply.text).toBe("The PF furnace filter is 20x25x4.");
    expect((await say("what's the office code")).reply.text).toMatch(/^You haven't told me that yet\./);
    expect((await say("remember my bank password is hunter2")).reply.text).toMatch(/password manager/);
    expect((await say("forget the PF furnace filter")).reply.text).toBe("Forgotten: The PF furnace filter is 20x25x4.");
    const r = await say("Seth's extension is 214");
    await tapChip(r.reply.id, r.reply.chips!.find((c) => c.act === "instead")!);
    expect((await open()).map((t) => t.title)).toEqual(["Seth's extension is 214"]);
    expect((await say("what's Seth's extension")).reply.text).toMatch(/^You haven't told me/);
  });
  it("someone else's day off isn't his", async () => {
    expect(u("Abby is off friday")).toMatchObject({ k: "task" }); expect(u("Friday is off")).toMatchObject({ k: "day", kind: "off" }); expect(u("I'm taking Friday off")).toMatchObject({ k: "day", kind: "off" });
    expect(u("lunch is at noon tomorrow")).toMatchObject({ k: "plan", plan: { title: "Lunch" } });
  });
});
