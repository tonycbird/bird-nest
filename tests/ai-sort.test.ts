import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it } from "vitest";
import * as C from "../src/head/core/clearhead.js";
import * as H from "../src/head/store";
import { planDump } from "../src/head/dump-sort";
import { checkAi, fixesFrom, planFromAi, secondLook, type AiSort } from "../src/lib/ai-sort";
import type { DumpItem } from "../src/head/dump-sort";
import { cleanSort, runSort, sortInput, sortMessages, SORT_MODEL } from "../worker/sort";

/* Dec 11: Brain dump asks AI first, the phone's own sorter underneath. These check the part that runs on the phone
   (is the answer in his words? → the same plan the phone makes) and the helper's side (prompt, answer cleanup). */
const DEC11 = "We are gonna go through and make sure that all this is done this is going to be my work to do list so everything that I need to do today for work I need to go around and make sure all the garbage are clean make sure that all the bathrooms are clean make sure that the kids ministry area is presentable and clean then I need to Do the floors in the lobby and reset the coffee and the hot water Then I believe that is all";
const GOOD: AiSort = {
  when: "today", where: "Work @ Church", items: [
    { title: "Clean all the garbage cans", when: "", where: "", kind: "task" },
    { title: "Clean all the bathrooms", when: "", where: "", kind: "task" },
    { title: "Make sure the kids ministry area is presentable and clean", when: "", where: "", kind: "task" },
    { title: "Do the floors in the lobby", when: "", where: "", kind: "task" },
    { title: "Reset the coffee and the hot water", when: "", where: "", kind: "task" },
  ],
};
const MIXED = "ok so tomorrow morning call Chris about the leak then I gotta pick up 2x4s and screws from home depot for the Jones fence and set the posts for the Jones fence we're out of milk and diapers I'm kind of stressed about money this week someday I want to build a treehouse for the kids oh and don't forget Abby's dentist appointment Thursday at 3";
const MIXED_AI: AiSort = {
  when: "", where: "", items: [
    { title: "Call Chris about the leak", when: "tomorrow morning", where: "", kind: "task" },
    { title: "Pick up 2x4s and screws from Home Depot", when: "tomorrow", where: "Jones fence", kind: "task" },
    { title: "Set the posts", when: "", where: "Jones fence", kind: "task" },
    { title: "Milk", when: "", where: "", kind: "shop" },
    { title: "Diapers", when: "", where: "", kind: "shop" },
    { title: "Stressed about money this week", when: "", where: "", kind: "thought" },
    { title: "Build a treehouse for the kids", when: "", where: "", kind: "someday" },
    { title: "Abby's dentist appointment", when: "Thursday at 3", where: "", kind: "task" },
  ],
};
const FRI = "2026-12-11", SAT = "2026-12-12";
let data: Awaited<ReturnType<typeof H.loadData>>, s: Awaited<ReturnType<typeof H.loadSettings>>;
let work = "";
const local = (t: string) => planDump(t, data, s).items;
beforeAll(async () => {
  C.setNow(new Date(2026, 11, 11, 11, 9));
  work = await H.createArea({ name: "Work @ Church" });
  await H.createArea({ name: "Home" });
  data = await H.loadData(); s = await H.loadSettings();
});

describe("is the answer in his words?", () => {
  it("a faithful answer is kept whole", () => {
    expect(checkAi(DEC11, GOOD, local(DEC11))?.items.length).toBe(5);
  });
  it("made-up things are dropped; too many and the phone sorts it", () => {
    const one = { ...GOOD, items: [...GOOD.items, { title: "Call the plumber about the boiler", when: "", where: "", kind: "task" as const }] };
    expect(checkAi(DEC11, one, local(DEC11))?.items.map((i) => i.title)).not.toContain("Call the plumber about the boiler");
    const many = { ...GOOD, items: [GOOD.items[0], ...["Paint the fence", "Call the plumber", "Order new chairs"].map((t) => ({ title: t, when: "", where: "", kind: "task" as const }))] };
    expect(checkAi(DEC11, many, local(DEC11))).toBeNull();
  });
  it("an answer that leaves most of it out isn't used", () => {
    expect(checkAi(DEC11, { ...GOOD, items: GOOD.items.slice(0, 1) }, local(DEC11))).toBeNull();
  });
  it("a day he didn't say is left off", () => {
    const r = checkAi(DEC11, { ...GOOD, items: [{ ...GOOD.items[0], when: "next Tuesday" }, ...GOOD.items.slice(1)] }, local(DEC11));
    expect(r?.items[0].when).toBe("");
  });
});

describe("the answer → the same plan the phone makes", () => {
  it("his Dec 11 dump: five things, today, work", () => {
    const p = planFromAi(GOOD, data, s);
    expect(p.items.map((i) => [i.title, i.dest, i.when, i.areaId === work])).toEqual([
      ["Clean all the garbage cans", "today", FRI, true],
      ["Clean all the bathrooms", "today", FRI, true],
      ["Make sure the kids ministry area is presentable and clean", "today", FRI, true],
      ["Do the floors in the lobby", "today", FRI, true],
      ["Reset the coffee and the hot water", "today", FRI, true],
    ]);
  });
  it("shopping, a thought, someday, a time, and a new job with two steps", () => {
    const p = planFromAi(checkAi(MIXED, MIXED_AI, local(MIXED))!, data, s);
    const row = (t: string) => p.items.find((i) => i.title === t)!;
    expect(row("Call Chris about the leak")).toMatchObject({ dest: "date", when: SAT, tod: "morning" });
    expect(row("Milk").dest).toBe("shop");
    expect(row("Diapers").dest).toBe("shop");
    expect(row("Stressed about money this week").dest).toBe("thought");
    expect(row("Build a treehouse for the kids").dest).toBe("someday");
    expect(row("Abby's dentist appointment")).toMatchObject({ dest: "event", when: "2026-12-17", time: "15:00" });
    expect(p.projects.map((x) => x.name)).toEqual(["Jones fence"]);
    expect(p.items.filter((i) => i.newProject === p.projects[0].key).length).toBe(2);
  });
  it("a thing already on the list is never a second one: left out, or it gets the day he said", async () => {
    const t = await H.createTask({ title: "Do the floors in the lobby" });
    const p = planFromAi(GOOD, await H.loadData(), s).items.find((i) => i.title === "Do the floors in the lobby")!;
    expect([p.dupOf, p.adds, p.keep]).toEqual([t.id, true, true]);
    await H.updateTask(t.id, { when: p.when });
    const q = planFromAi(GOOD, await H.loadData(), s).items.find((i) => i.title === "Do the floors in the lobby")!;
    expect([q.dupOf, q.adds, q.keep]).toEqual([t.id, false, false]);
  });
});

describe("the phone first, then a second look (Dec 29)", () => {
  const T = (t: string, x: Partial<DumpItem> = {}): DumpItem => ({ id: "p-" + t, title: t, dest: "later", keep: true, when: null, due: null, time: null, tod: null, est: null, contexts: [], areaId: null, projectId: null, notes: null, newProject: null, ...x });
  const show = (f: ReturnType<typeof fixesFrom>) => f.map((x) => `${x.out.map((o) => o.slice(2)).join(" + ")} → ${x.in.map((i) => `${i.title}${i.when ? " · " + i.when + (i.time ? " " + i.time : "") : ""}`).join(" | ")}`);
  it("no answer (offline, signed out, slow), a broken one, an error: nothing changes", async () => {
    const plan = planDump(DEC11, data, s);
    expect(plan.items.length).toBe(5);
    expect(await secondLook(DEC11, plan, data, s, async () => null)).toEqual([]);
    expect(await secondLook(DEC11, plan, data, s, async () => ({ when: "", where: "", items: [] }))).toEqual([]);
    expect(await secondLook(DEC11, plan, data, s, async () => { throw new Error("x"); })).toEqual([]);
  });
  it("when the phone had it right, his list doesn't move", async () => {
    expect(await secondLook(DEC11, planDump(DEC11, data, s), data, s, async () => GOOD)).toEqual([]);
    expect(await secondLook(MIXED, planDump(MIXED, data, s), data, s, async () => MIXED_AI)).toEqual([]);
  });
  it("two things the phone ran together come apart, on the day he said", () => {
    const mine = [T("Order the elk tag apply to the Montana draw", { dest: "date", when: SAT, from: 0, said: "order the elk tag apply to the Montana draw tomorrow" }), T("Call Dave", { from: 1, said: "call Dave" })];
    expect(show(fixesFrom([T("Order the elk tag"), T("Apply to the Montana draw"), T("Call Dave")], mine))).toEqual([`Order the elk tag apply to the Montana draw → Order the elk tag · ${SAT} | Apply to the Montana draw · ${SAT}`]);
  });
  it("one thing it cut in two goes back together", () => {
    const mine = [T("Buy a new mop", { from: 0, said: "buy a new mop" }), T("Head and those green scrubby pads for", { from: 1, said: "head and those green scrubby pads for church" })];
    expect(show(fixesFrom([T("Buy a new mop head and green scrubby pads")], mine))).toEqual(["Buy a new mop + Head and those green scrubby pads for → Buy a new mop head and green scrubby pads"]);
  });
  it("half a thought gets its words fixed, and keeps the phone's day and time", () => {
    const mine = [T("Is the fall cleanup", { dest: "date", when: SAT, time: "09:00", from: 0, said: "Saturday is the fall cleanup at 9" })];
    expect(show(fixesFrom([T("Fall cleanup", { dest: "date", when: FRI, time: "21:00" })], mine))).toEqual([`Is the fall cleanup → Fall cleanup · ${SAT} 09:00`]);
  });
  it("a plan's day, time and place are never the AI's to change", () => {
    const mine = [T("Meeting with TJ", { dest: "event", when: SAT, time: "06:30", place: "Union Coffee", from: 0, said: "I have a meeting at 6:30 AM with TJ at Union Coffee" })];
    expect(fixesFrom([T("Meeting with TJ at Union Coffee", { dest: "event", when: SAT, time: "18:30" })], mine)).toEqual([]);
  });
});

describe("the helper's side", () => {
  it("the prompt: rules, three worked examples (his Dec 11 and Dec 14 dumps), then his dump", () => {
    const m = sortMessages({ text: "call bob", today: FRI, weekday: "Friday", areas: ["Home"], projects: [] });
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "user", "assistant", "user", "assistant", "user"]);
    expect(m[7].content).toContain('"""\ncall bob\n"""');
    expect(JSON.parse(m[2].content).items.length).toBe(5);
    expect(JSON.parse(m[6].content)).toMatchObject({ when: "tomorrow", items: expect.arrayContaining([expect.objectContaining({ title: "Write 1 Corinthians 10:13" })]) });
  });
  it("a right answer that fixes his dictation is kept (Dec 14)", () => {
    const DEC14 = "This is my to-do list for tomorrow first we will wake up and check the meat and get it ready to be filled. Then we will clean the smoker and begin smoking the sticks after those are smoking. We are going to make the breakfast sausages and fill those casings once the snack sticks are done. We will rotate to the sausages at some point we will need to buy letters from the store that I can write Bible verses in we will wrap Thomas's gift and Wright first Corinthians 1013.";
    const ai = { when: "tomorrow", where: "", items: [
      { title: "Check the meat and get it ready to be filled", when: "", where: "", kind: "task" as const },
      { title: "Clean the smoker", when: "", where: "", kind: "task" as const },
      { title: "Begin smoking the snack sticks", when: "", where: "", kind: "task" as const },
      { title: "Make the breakfast sausages", when: "", where: "", kind: "task" as const },
      { title: "Fill the sausage casings", when: "", where: "", kind: "task" as const },
      { title: "Buy letters from the store for writing Bible verses", when: "", where: "", kind: "task" as const },
      { title: "Wrap Thomas's gift", when: "", where: "", kind: "task" as const },
      { title: "Write 1 Corinthians 10:13", when: "", where: "", kind: "task" as const },
    ] };
    const ok = checkAi(DEC14, ai, local(DEC14));
    expect(ok?.items.map((i) => i.title)).toContain("Write 1 Corinthians 10:13");
    expect(ok?.items.length).toBe(8);
    expect(ok?.when).toBe("tomorrow");
  });
  it("the answer is cleaned whatever shape it comes in", () => {
    const obj = { response: { when: "today", where: "", items: [{ title: "Fix the door.", when: "", where: "", kind: "chore" }, { title: "" }] } };
    expect(cleanSort(obj)).toEqual({ when: "today", where: "", items: [{ title: "Fix the door", when: "", where: "", kind: "task" }] });
    expect(cleanSort({ response: '```json\n{"when":"","where":"","items":[{"title":"Call Bob","when":"","where":"","kind":"task"}]}\n```' })?.items[0].title).toBe("Call Bob");
    expect(cleanSort({ response: "Sorry, I can't" })).toBeNull();
    expect(cleanSort(null)).toBeNull();
  });
  it("what the phone sends is checked", () => {
    expect(sortInput({ text: "" })).toBe("empty");
    expect(sortInput({ text: "x".repeat(7000) })).toBe("too long");
    const ok = sortInput({ text: "call bob\nfix door", today: FRI, weekday: "Friday", areas: ["Home", 5], projects: "nope" });
    expect(ok).toMatchObject({ text: "call bob\nfix door", today: FRI, weekday: "Friday", areas: ["Home"], projects: [] });
  });
  it("JSON mode first; plain text if the model can't meet it", async () => {
    const calls: unknown[] = [];
    const ai = { run: async (model: string, input: unknown) => {
      calls.push(input);
      expect(model).toBe(SORT_MODEL);
      if ((input as { response_format?: unknown }).response_format) throw new Error("JSON Mode couldn't be met");
      return { response: '{"when":"","where":"","items":[{"title":"Call Bob","when":"","where":"","kind":"task"}]}' };
    } };
    const r = await runSort(ai, { text: "call bob", today: FRI, weekday: "Friday", areas: [], projects: [] });
    expect(r?.items[0].title).toBe("Call Bob");
    expect(calls.length).toBe(2);
  });
});
