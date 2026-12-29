/* Every everyday phrase, said for real on a full day, then undone (Dec 26). Perch must never throw, never say "undefined",
   and Undo must put his tasks, day and lists back exactly. Then the same phrases with typos, no punctuation, cut short. */
import "fake-indexeddb/auto";
import EVERYDAY from "./everyday.txt?raw";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "../src/lib/db";
import * as H from "../src/head/store";
import * as T from "../src/lib/talk";
import { fillWeek } from "../src/lib/week";
import { fillDays } from "../src/lib/autofill";
import { addsNow } from "../src/lib/adds";
import { factStore } from "../src/lib/remember";
import { listStore, stepsFrom } from "../src/lib/lists";
import { dateStore } from "../src/lib/dates";
import { jobStore } from "../src/lib/jobs";
import { makePlan } from "../src/lib/study";

const TUE = "2026-12-29", WED = "2026-12-30";
const store: Record<string, string> = {};
vi.stubGlobal("document", { documentElement: { dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} } }, querySelector: () => null, querySelectorAll: () => [] });
vi.stubGlobal("localStorage", { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } });
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterAll(() => { vi.useRealTimers(); });
beforeEach(async () => {
  for (const k of Object.keys(store)) delete store[k];
  vi.setSystemTime(new Date(`${TUE}T18:00:00Z`)); await db.delete(); await db.open(); T.clearThread();
  await fillWeek(TUE, null); await fillWeek(WED, null);
  for (const [title, x] of [["Order furnace filters", { when: TUE }], ["Fix the gym door", { when: TUE }], ["Call Dave", { when: TUE }], ["Greek paper", { due: "2027-01-09" }], ["Clean the smoker", { when: WED }], ["Salt the walks", { when: TUE, time: "17:00" }],
    ["Tile quote", { waiting: { who: "Dave", since: TUE, followUp: null } }], ["Paint the lobby", { someday: true }]] as [string, object][]) await H.createTask({ title, ...x });
  for (const [i, text] of ["The PF furnace filter is 20x25x4", "The gym door code is 4471", "Seth's extension is 214"].entries()) await factStore.save({ id: "f" + i, text, at: i, added: "2026-12-01" } as never);
  await listStore.save({ id: "l1", name: "Sunday open", steps: stepsFrom("Unlock doors\nLights\nHeat"), days: [0], at: "start", buzz: false, made: 1 } as never);
  await dateStore.save({ id: "d1", who: "Dad", what: "birthday", md: "03-03", year: null, made: 1 });
  await makePlan("Quiz", "2027-01-15", 180);
  await jobStore.save({ id: "j1", client: "Smith", what: "Deck repair", rate: 5000, clock: [{ from: Date.now() - 3600e3, to: null }], parts: [], day: TUE, made: 1 }); await jobStore.save({ id: "j2", client: "Jones", what: "Fence", rate: 5000, clock: [], flat: 20000, parts: [], day: TUE, made: 2, doneAt: 5 });
  await db.calendar.put({ id: "g1|" + WED, day: WED, start: "09:00", end: "10:00", title: "Staff meeting", all_day: false, calendar: "Anthony", rsvp: "accepted" });
  await fillDays();
});
const SKIP = new Set(["_u", "updatedAt", "updated_at", "history", "reschedules", "order", "id", "made", "at", "by", "created_at", "createdAt", "todayOrder", "repeatNextId"]);
const bare = (x: unknown): unknown => (Array.isArray(x) ? x.map(bare) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !SKIP.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, bare(v)])) : x);
const state = async () => JSON.stringify({
  tasks: (await db.tasks.toArray()).map(bare).map((x) => JSON.stringify(x)).sort(),
  blocks: (await db.blocks.toArray()).filter((b) => !b.deleted_at).map(bare).map((x) => JSON.stringify(x)).sort(),
  settings: (await db.settings.toArray()).filter((s) => s.value != null && !/^mark:|^head$/.test(s.key)).map((s) => JSON.stringify([s.key.replace(/:.*/, ""), bare(s.value)])).filter((x) => !/^\["(days|dateday|swap)",(\{\}|null)\]$|^\["prayers",\{"items":\[\]\}\]$|^\["bird",\{\}\]$/.test(x)).sort(),
  adds: addsNow().filter((a) => a.status !== "canceled").map((a) => a.title).sort(),
}, null, 1);
const SAID = EVERYDAY.trim().split("\n").map((l) => l.split("  →  ")[0]);

it.each(SAID)("%s", async (t) => {
  const before = await state();
  const { reply } = await T.say(t);
  expect(reply.text.length).toBeGreaterThan(2);
  for (const x of [reply.text, ...(reply.chips ?? []).map((c) => c.label)]) expect(x).not.toMatch(/undefined|NaN|\bnull\b|\[object|didn't work/);
  const undo = reply.chips?.find((c) => c.act === "undo");
  if (undo) { await T.tapChip(reply.id, undo); expect(await state(), reply.text).toBe(before); }
});

it("typos, no punctuation, shouting, cut short, doubled: never breaks", async () => {
  let seed = 5; const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 1200; i++) {
    let t = SAID[Math.floor(r() * SAID.length)]; const k = Math.floor(r() * 6), n = Math.floor(r() * t.length);
    if (k === 0) t = t.slice(0, n) + t.slice(n + 1); else if (k === 1) t = t.toUpperCase(); else if (k === 2) t = t.slice(0, n); else if (k === 3) t = `${t} and ${SAID[Math.floor(r() * SAID.length)]}`; else if (k === 4) t = t.split(" ").reverse().join(" "); else t = `  ${t.replace(/ /g, "  ")}…?!`;
    const { reply } = await T.say(t);
    expect(reply.text, t).not.toMatch(/undefined|NaN|\bnull\b|\[object|didn't work/);
  }
}, 120_000);
