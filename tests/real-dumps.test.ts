import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { planDump, type DumpItem } from "../src/head/dump-sort";
import type { HeadData, HeadSettings } from "../src/head/types";
import { REAL_DUMPS } from "./real-dumps";
import { MIXED } from "./mixed-dumps";
import { FRESH } from "./fresh-dumps";
import { doerOf } from "../src/lib/dump-do";
import { CTX } from "./everyday-ctx";
/* Tuesday, December 29, 2026, midday: these are about "tomorrow" and "Friday", so the clock stands still. */
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T20:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

/* His areas and three projects, so a chore can land in one, and a stray "kitchen" can't. */
const areas = new Map([["a1", "Church"], ["a2", "Handyman business"], ["a3", "Family & home"], ["a4", "Theology degree"], ["a5", "Personal"]].map(([id, name]) => [id, { id, name }]));
const projects = new Map([
  ["p1", { id: "p1", name: "Shed build", status: "active", areaId: "a5" }], ["p2", { id: "p2", name: "Backyard redo", status: "active", areaId: "a3" }],
  ["p3", { id: "p3", name: "Jon Wolfe kitchen", status: "active", areaId: "a2", client: { name: "Jon Wolfe" } }],
]);
const data = { tasks: new Map(), projects, areas } as unknown as HeadData, S = { features: {} } as unknown as HeadSettings;
/* As on his phone: Perch also hears what it can simply do ("I'm off Friday", "paid Chase"). His week: work Wednesday to Sunday, handyman Tuesday. */
const doer = doerOf(CTX as never, [], (d) => new Date(d + "T12:00:00Z").getUTCDay() === 1);
const row = (x: DumpItem) => `  ${x.dest === "today" || x.dest === "date" || x.dest === "later" ? "do" : x.dest === "do" ? "PERCH" : x.dest}: ${x.title}${x.hint ? ` [${x.hint}]` : ""}${x.when ? ` · ${x.when.slice(5)}` : ""}${x.time ? ` ${x.time}${x.end ? `-${x.end}` : ""}` : ""}${x.guess ? "?" : ""}${x.due ? ` · due ${x.due.slice(5)}` : ""}${x.place ? ` @ ${x.place}` : ""}${x.repeat ? ` · every ${x.repeat.interval ?? 1} ${x.repeat.freq}${x.repeat.days ? ` ${x.repeat.days.join("")}` : ""}` : ""}${x.projectId ? ` #${(projects.get(x.projectId) as { name: string }).name}` : ""}${x.notes ? `\n      (${x.notes.replace(/\n/g, " ")})` : ""}`;

describe("his real dumps", () => {
  it("every one comes out the way it was read by hand", async () => {
    const out = REAL_DUMPS.map((d) => `${d}\n${planDump(d, data, S, { nowMin: 720, doer }).items.map(row).join("\n")}`).join("\n\n") + "\n";
    await expect(out).toMatchFileSnapshot("./real-dumps.txt");
  });
  it("the ones with everything in them: what's done, days off, birthdays, who owes him", async () => {
    const open = ["Call Dave", "Fix the gym door", "Change the furnace filters"].map((title, i) => ({ id: "t" + i, title, status: "open", createdAt: i, order: i, projectId: null, areaId: null }));
    const d2 = { ...data, projects: new Map(), tasks: new Map(open.map((t) => [t.id, t])) } as unknown as HeadData, hear = doerOf(CTX as never, open as never, (d) => new Date(d + "T12:00:00Z").getUTCDay() === 1, ["milk"]);
    const out = MIXED.map((d) => `${d}\n${planDump(d, d2, S, { nowMin: 720, doer: hear }).items.map(row).join("\n")}`).join("\n\n") + "\n";
    await expect(out).toMatchFileSnapshot("./mixed-dumps.txt");
  });
  it("thirty new ones, with a full list around them", async () => {
    const names = ["Shed build", "Backyard redo", "Jon Wolfe kitchen", "Truck bed build", "Battery lamps", "Handyman ads", "Land search", "Smith bathroom remodel", "Kids ministry", "Garage butcher shop", "California trip", "Gym door"];
    const has = new Map(names.map((name, i) => [`q${i}`, { id: `q${i}`, name, status: "active", areaId: null }])), open = ["Call Dave", "Buy milk", "Fix the gym door"].map((title, i) => ({ id: "t" + i, title, status: "open", createdAt: i, order: i, projectId: null, areaId: null }));
    const d3 = { tasks: new Map(open.map((t) => [t.id, t])), projects: has, areas } as unknown as HeadData, hear = doerOf(CTX as never, open as never, (d) => new Date(d + "T12:00:00Z").getUTCDay() === 1, ["milk"]);
    const out = FRESH.map((d) => `${d}\n${planDump(d, d3, S, { nowMin: 720, doer: hear }).items.map((x) => `${row({ ...x, projectId: null })}${x.projectId ? `  #${has.get(x.projectId)!.name}` : ""}${x.keep ? "" : "  (has it)"}`).join("\n")}`).join("\n\n") + "\n";
    await expect(out).toMatchFileSnapshot("./fresh-dumps.txt");
  });
  it("never leaves one of his words behind", () => {
    const small = new Set("about after again also another around because before could doing don't down every everything from getting gonna gotta have haven't here into just know last like little make maybe more need next okay over please probably really remind should some something somebody someone still stuff supposed sure than that that's their them then there there's these they they're thing things think this those through today tomorrow tonight want wants week weekend went were what what's when where which while will with would your morning night afternoon evening sunday monday tuesday wednesday thursday friday saturday january february march april june july august september october november december forgetting forget thinking told tell promised noticed realized alright perch bunch plan crazy things people been being month until first second third weekday bright early going said list that'll them- fully three finally idea dump brain look- come coming guess believe yeah thing's happen each once noon midnight walking today's here's it'll you'd she'd he'd we're let's can't year's asked other means forgot sometime needs invited bringing moved almost someday between having charged point taking order restock church school groceries minutes pastor holiday".split(" "));
    const root = (w: string) => w.replace(/'s?$/, "").replace(/(?:ing|ed|es|s|ies|y)$/, "").slice(0, 6);
    const lost: string[] = [];
    for (const d of REAL_DUMPS) {
      const its = planDump(d, data, S, { nowMin: 720, doer }).items, shown = new Set(its.map((x) => `${x.title} ${x.notes ?? ""} ${x.place ?? ""} ${x.who ?? ""} ${x.projectId ? (projects.get(x.projectId) as { name: string }).name : ""} ${x.src ?? ""}`).join(" ").toLowerCase().split(/[^a-z0-9']+/).map(root));
      const miss = d.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length >= 5 && !/^\d/.test(w) && !small.has(w) && !shown.has(root(w)));
      if (miss.length) lost.push(`${miss.join(", ")} ← ${d}`);
    }
    // The only thing gone is what he took back: "the baby's passport, no wait, his social security card".
    expect(lost).toEqual([expect.stringContaining("passport")]);
  });
});
