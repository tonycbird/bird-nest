/* What he says out loud, heard right (Dec 29: "I say that I have something at 6:30 in the morning, it automatically pinned it
   to p.m."). Thousands of spoken plans built from the pieces people really use, each with its known answer, and the sentences
   we read one by one (tests/heard.txt: what he said → what Perch does with it). The version he had got 41 of these 4,000. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { spokenPlans, TODAY } from "./spoken";
import { understand } from "../src/lib/talk-words";
import { pieces, planDump, saidItems } from "../src/head/dump-sort";
import { readTask } from "../src/lib/task-words";
import { hear, hearAll } from "../src/lib/hear";
import type { Plan } from "../src/lib/plan-words";
import type { HeadData, HeadSettings } from "../src/head/types";
/* Tuesday, December 29, 2026, midday: these are about "tomorrow" and "Friday", so the clock stands still. */
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

const NOON = 12 * 60, ctx = { today: TODAY, bills: ["Power", "Chase Card"], nowMin: NOON };
const right = (p: Partial<Plan> | undefined, w: { title: string; day: string; start: string; place?: string; who?: string | null }) =>
  !!p && p.title === w.title && p.day === w.day && p.start === w.start && (p.place ?? undefined) === w.place && (p.who ?? null) === (w.who ?? null);

describe("plans, said out loud", () => {
  it("his own sentence: 6:30 in the morning is 6:30 AM", () => {
    expect(understand("Hey tomorrow I have a meeting at 6:30 in the morning with TJ at Union coffee", ctx)).toEqual({ k: "plan", plan: { title: "Meeting with TJ", day: "2026-12-30", start: "06:30", end: "07:30", place: "Union Coffee", who: "TJ" } });
  });
  for (const seed of [11, 5, 2027]) it(`4,000 of them, every one right (${seed})`, () => {
    const wrong: string[] = [];
    for (const { said, want } of spokenPlans(4000, seed)) {
      const i = understand(said, ctx, pieces);
      if (i.k !== "plan" || !right(i.plan, want)) wrong.push(`${said}\n   ${i.k === "plan" ? JSON.stringify(i.plan) : i.k}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  }, 60_000);
  it("hearing twice changes nothing", () => {
    for (const { said } of spokenPlans(800, 3)) { const h = hear(said, TODAY); expect(hear(h, TODAY)).toBe(h); }
  });
});

describe("the sentences read one by one", () => {
  const none = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
  const show = (l: string) => {
    let i = understand(l, ctx, pieces);
    if (i.k === "said") { const got = saidItems(i.text, none, S, NOON); if (got) return `SAID ${got.map((x) => `${x.dest} | ${x.title} | ${[x.when, x.time, x.due && `due ${x.due}`, x.repeat && JSON.stringify(x.repeat)].filter(Boolean).join(" ") || "no day"}${x.guess ? " | guess" : ""}${x.notes ? ` | (${x.notes})` : ""}`).join("  +  ")}`; i = i.was; }
    if (i.k === "plan") { const p = i.plan; return `PLAN ${p.title} | ${p.day} ${p.start ?? "?"}-${p.end ?? "?"}${p.place ? ` | at ${p.place}` : ""}${p.who ? ` | ${p.who}` : ""}${p.guess ? " | guess" : ""}${p.moved ? " | moved" : ""}`; }
    if (i.k === "task") { const r = readTask(i.text, { weekStart: 1, contexts: [], projects: [], areas: [], today: TODAY }, TODAY, NOON), f = r.fields as { when?: string; time?: string; due?: string; est?: number; repeat?: unknown }; return `TASK ${r.title} | ${[f.when, f.time, f.due && `due ${f.due}`, f.est && `${f.est} min`, f.repeat && JSON.stringify(f.repeat)].filter(Boolean).join(" ") || "no day"}${r.heard.guess ? " | guess" : ""}${i.remind ? " | remind" : ""}${i.sure ? "" : " | asks"}`; }
    const { k, ...rest } = i as { k: string }; return `${k} ${JSON.stringify(rest)}`;
  };
  it("means what he means", async () => {
    const lines = (await import("./heard-lines")).HEARD;
    await expect(lines.map((l) => `${l}\n   → ${show(l)}`).join("\n") + "\n").toMatchFileSnapshot("./heard.txt");
  });
});

describe("the same ears in the dump", () => {
  const data = { tasks: new Map(), projects: new Map(), areas: new Map() } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
  it("a plan in the middle of a list is a plan, with its time and its place", () => {
    const wrong: string[] = [], xs = spokenPlans(1500, 21);
    xs.forEach(({ said, want }, i) => {
      if (/^(?:I forgot|I just remembered|before I forget|just so you know|real quick|hey perch|hey|okay|oh|alright|um|so)\b/i.test(said)) return; // how he'd start a message, not a list
      const before = ["fix the gym door. ", "call Chris about the leak and ", "I need to order furnace filters then "][i % 3], text = before + said.replace(/[. ]*(?:please|thanks)?\.?$/, "") + ". Also salt the walks";
      const got = planDump(text, data, S, { nowMin: NOON }).items.filter((x) => x.dest === "event");
      if (got.length !== 1 || !right({ title: got[0].title, day: got[0].when!, start: got[0].time, place: got[0].place ?? null, who: got[0].who ?? null }, want)) wrong.push(`${text}\n   ${JSON.stringify(planDump(text, data, S, { nowMin: NOON }).items.map((x) => [x.dest, x.title, x.when, x.time, x.place]))}`);
    });
    expect(wrong.slice(0, 6)).toEqual([]);
  }, 60_000);
  it("keeps his lines his lines", () => { expect(hearAll("call Dave at half past six in the morning\nlunch with TJ at noon", TODAY)).toBe("call Dave at 6:30 AM\nlunch with TJ at noon"); });
});
