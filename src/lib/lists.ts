/* Shift checklists (Dec 26, X2). Building rounds, Sunday open, Saturday close: the same steps every time, carried in his
   head. A list has a name, its steps, the days it's for and when it comes up (when the shift starts, near its end, at a
   time, or only when he asks). It shows on Today when it's time, he taps the steps, and it's empty again next time.
   Each list is its own saved row ("list:<id>"). */
import { db } from "./db";
import { itemStore, newId, type Item } from "./items";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "./time";
import { loadDay } from "./river";
import { blocksFor, dowOf, loadWeek, weekKeyOf, type Week } from "./week";
import type { Buzz } from "./push";

export type When = "start" | "end" | "ask" | string; // or "07:30"
export interface ListStep { id: string; text: string }
export interface CheckList extends Item {
  name: string; steps: ListStep[]; days: number[]; at: When; buzz: boolean; made: number;
  done?: { day: string; ids: string[] };   // today's ticks; another day's don't count
  log?: string[];                          // the days it was finished (newest first)
}
export const listStore = itemStore<CheckList>("list");
export const useLists = () => [...listStore.use()].sort((a, b) => a.made - b.made);
export const END_LEAD = 60; // "near the end": an hour before the shift is over
const LOG = 60;

export const ticked = (l: CheckList, day: string): Set<string> => new Set(l.done?.day === day ? l.done.ids.filter((id) => l.steps.some((s) => s.id === id)) : []);
export const isDone = (l: CheckList, day: string) => l.steps.length > 0 && ticked(l, day).size >= l.steps.length;

/** Tick or untick a step. Says when that finished the list. */
export async function tickStep(id: string, step: string, day = todayKey()): Promise<{ finished: boolean; undo: () => Promise<void> } | null> {
  return db.transaction("rw", db.settings, async () => {
    const l = await listStore.get(id);
    if (!l || !l.steps.some((s) => s.id === step)) return null;
    const on = ticked(l, day);
    if (on.has(step)) on.delete(step); else on.add(step);
    const full = on.size >= l.steps.length;
    const log = (l.log ?? []).filter((d) => d !== day);
    const undo = await listStore.save({ ...l, done: { day, ids: [...on] }, log: full ? [day, ...log].slice(0, LOG) : log });
    return { finished: full, undo };
  });
}
export async function startOver(id: string, day = todayKey()): Promise<() => Promise<void>> {
  const l = await listStore.get(id);
  return l ? listStore.save({ ...l, done: { day, ids: [] }, log: (l.log ?? []).filter((d) => d !== day) }) : async () => undefined;
}

/** The steps from what he typed, one a line: the same words keep their tick. */
export function stepsFrom(text: string, was: ListStep[] = []): ListStep[] {
  const left = [...was];
  return text.split("\n").map((x) => x.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 60).map((t) => {
    const i = left.findIndex((s) => s.text.toLowerCase() === t.toLowerCase());
    return i >= 0 ? { ...left.splice(i, 1)[0], text: t } : { id: newId(), text: t };
  });
}

/* ---------- when it comes up ---------- */
export interface Shift { start: string; end: string }
/** His shift that day: work, or handyman jobs. From the day itself when it's laid out (a day off has none), else his usual week. */
export async function shiftOf(day: string, w?: Week): Promise<Shift | null> {
  const pick = (xs: { key: string | null; start: string; end: string | null }[]) => { const b = xs.find((x) => x.key === "work") ?? xs.find((x) => x.key === "handyman"); return b ? { start: b.start, end: b.end ?? "17:00" } : null; };
  const real = (await loadDay(day)).filter((b) => b.source_type === "week");
  if (real.length || (await db.settings.get("swap:" + day))?.value) return pick(real.filter((b) => b.status !== "skipped").map((b) => ({ key: weekKeyOf(b), start: b.start, end: b.end })));
  return pick(blocksFor(w ?? (await loadWeek()), day).map((b) => ({ key: b.key, start: b.start, end: b.end ?? null })));
}
/** The minute a list comes up that day, or null (not its day, no shift, only when he asks). */
export function dueAt(l: CheckList, day: string, shift: Shift | null, usuallyWorks = true): number | null {
  if (!l.steps.length || l.at === "ask" || !l.days.includes(dowOf(day))) return null;
  if (/^\d{2}:\d{2}$/.test(l.at)) return minutes(l.at);
  if (!shift) return usuallyWorks ? null : l.at === "end" ? 16 * 60 : 8 * 60; // a day he never works, picked on purpose
  return l.at === "end" ? Math.max(minutes(shift.start), minutes(shift.end) - END_LEAD) : minutes(shift.start);
}
/** The lists to show now: their time has come today and they aren't finished. */
export function listsNow(ls: CheckList[], day: string, nowMin: number, shift: Shift | null, usuallyWorks = true): CheckList[] {
  return ls.map((l) => ({ l, at: dueAt(l, day, shift, usuallyWorks) })).filter((x) => x.at != null && nowMin >= x.at - 15 && !isDone(x.l, day))
    .sort((a, b) => b.at! - a.at! || a.l.made - b.l.made).map((x) => x.l); // the newest one up leads (closing over opening)
}
const worksOn = (w: Week, day: string) => blocksFor(w, day).some((b) => b.key === "work" || b.key === "handyman");
export async function dueLists(day = todayKey(), nowMin = minutes(nowHHMM())): Promise<CheckList[]> {
  const ls = await listStore.all();
  if (!ls.length) return [];
  const w = await loadWeek();
  return listsNow(ls, day, nowMin, await shiftOf(day, w), worksOn(w, day));
}

/** The next week of buzzes: "Sunday open · 6 steps", when it comes up. */
export async function listBuzzes(today: string, now: number): Promise<Buzz[]> {
  const ls = (await listStore.all()).filter((l) => l.buzz && l.at !== "ask" && l.steps.length);
  if (!ls.length) return [];
  const w = await loadWeek();
  const out: Buzz[] = [];
  for (let n = 0; n < 7; n++) {
    const day = addDays(today, n), shift = await shiftOf(day, w), usual = worksOn(w, day);
    for (const l of ls) {
      const m = dueAt(l, day, shift, usual);
      if (m == null || (n === 0 && isDone(l, day))) continue;
      const at = new Date(`${day}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`).getTime();
      if (at <= now + 30_000) continue;
      out.push({ id: `list:${l.id}:${day}`, at, title: l.name.slice(0, 58), body: `${l.steps.length} ${l.steps.length === 1 ? "step" : "steps"}. First: ${l.steps[0].text}.`.slice(0, 150), tag: `l${l.id}`.slice(0, 40), url: `/?open=list&id=${encodeURIComponent(l.id)}`, ttl: 3600 });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 20);
}

/* ---------- words (pure) ---------- */
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const DAY1 = ["S", "M", "T", "W", "T", "F", "S"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Sunday open" → Sundays, when the shift starts. "Saturday closing" → Saturdays, near the end. "Building rounds" → when he asks. */
export function whenFrom(name: string): { days: number[]; at: When } {
  const s = name.toLowerCase();
  let days = DAYS.flatMap((d, i) => (new RegExp(`\\b${d}s?\\b|\\b${d.slice(0, 3)}\\b`).test(s) ? [i] : []));
  if (/\bweekdays?\b/.test(s)) days = [1, 2, 3, 4, 5];
  else if (/\bweekends?\b/.test(s)) days = [0, 6];
  else if (/\b(every ?day|daily)\b/.test(s)) days = [0, 1, 2, 3, 4, 5, 6];
  const end = /\b(clos(?:e|ing)|lock ?up|shut ?down|end of (?:the )?(?:day|shift)|tear ?down|clean ?up)\b/.test(s), start = /\b(open(?:ing)?|set ?up|start(?: of)?)\b/.test(s);
  return { days, at: days.length ? (end ? "end" : "start") : end || start ? (end ? "end" : "start") : "ask" };
}
/** "a, b and c", "a then b", lines: the steps he said. `pieces` is the dump's splitter, for a run-on with no commas. */
export function stepsSaid(t: string, pieces?: (t: string) => string[]): string[] {
  const tidy = (x: string) => cap(x.replace(/^\s*(?:and then|then|and|also|first|next|finally|lastly)[, ]+/i, "").replace(/[.\s]+$/, "").trim());
  let xs = t.split(/\s*(?:[,;\n]|\band then\b|\bthen\b)\s*/i).filter((x) => x.trim());
  if (xs.length > 1) xs = xs.flatMap((x, i) => (i === xs.length - 1 ? x.split(/\s+and\s+(?=\S+\s+\S)/i) : [x]));
  else if (pieces) { const p = pieces(t); if (p.length > 1) xs = p; else xs = t.split(/\s+and\s+/i); }
  return xs.map(tidy).filter((x) => x.length > 1);
}
export interface NewList { name: string; steps: string[]; days: number[]; at: When }
const RHYTHM = /\b(open|opening|close|closing|rounds?|lock ?up|walk ?through|routine)\b/i; // enough on its own; the rest need the word "list"
const NAMEY = /\b(open|opening|close|closing|rounds?|set ?up|tear ?down|lock ?up|walk ?through|routine|shift|inspection|prep|clean ?up|reset)\b/i;
/** "Make a checklist for Sunday open: unlock the doors, turn on the heat", "building rounds checklist: …". */
export function listSaid(said: string, pieces?: (t: string) => string[]): NewList | null {
  const t = said.replace(/\s+/g, " ").trim();
  const clean = (n: string) => cap(n.replace(/^(?:my|the|a|an|our|new)\s+/i, "").replace(/\s+(?:check ?list|list)$/i, "").trim());
  const make = (name: string, steps: string): NewList | null => { const n = clean(name); const xs = stepsSaid(steps, pieces); return n && n.split(" ").length <= 7 && xs.length ? { name: n, steps: xs, ...whenFrom(n) } : null; };
  let m = /^(?:please )?(?:make|create|start|add|new|build|here'?s)(?: me)?(?: a| an| my| the| our)?(?: new)? check ?list (?:for|called|named)\s+(?:the |my )?(.+?)\s*(?::|,| with| that says| -)\s+(.+)$/i.exec(t);
  if (m) return make(m[1], m[2]);
  m = /^(?:please )?(?:(?:make|create|add|new|build|here'?s)(?: me)?\s+)?(?:(?:my|the|a|an|our)\s+)?(?:new\s+)?(.{3,50}?)\s+check ?list\s*(?::|,| is| with| -)\s+(.+)$/i.exec(t);
  if (m) return make(m[1], m[2]);
  // "Sunday open list: unlock the doors, …" and "building rounds: …", when the name sounds like one.
  m = /^(?:(?:my|the|our)\s+)?(.{3,40}?)(\s+list)?\s*:\s+(.+)$/i.exec(t);
  if (m) m = [m[0], m[1], m[3], m[2] ?? ""] as unknown as RegExpExecArray;
  if (m && (m[3] ? NAMEY : RHYTHM).test(m[1]) && !/\b(to ?do|grocery|shopping|prayer)\b/i.test(m[1]) && stepsSaid(m[2], pieces).length >= 2) return make(m[1], m[2]);
  return null;
}
const keyOf = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(?:the|my|our|a|check ?list|list)\b/g, " ").replace(/\bopening\b/g, "open").replace(/\bclosing\b/g, "close").replace(/s\b/g, "").replace(/\s+/g, " ").trim();
/** The list he means by name ("the sunday opening checklist" is "Sunday open"). */
export function listNamed<T extends { name: string }>(x: string, ls: T[]): T | null {
  const k = keyOf(x);
  if (!k) return null;
  return ls.find((l) => keyOf(l.name) === k) ?? (ls.filter((l) => keyOf(l.name).split(" ").every((w) => k.split(" ").includes(w)) || k.split(" ").every((w) => keyOf(l.name).split(" ").includes(w))).length === 1
    ? ls.find((l) => keyOf(l.name).split(" ").every((w) => k.split(" ").includes(w)) || k.split(" ").every((w) => keyOf(l.name).split(" ").includes(w)))! : null);
}
export type ListAsk = { do: "open"; name: string } | { do: "add"; name: string; step: string } | { do: "take"; name: string; step: string } | { do: "left"; name: string };
/** Things said about a list he has. */
export function listAsk(said: string, names: { name: string }[]): ListAsk | null {
  if (!names.length) return null;
  const t = said.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const has = (x: string) => listNamed(x, names)?.name ?? null;
  let m = /^(?:add|put)\s+(.+?)\s+(?:to|on|onto)\s+(?:my |the |our )?(.+?)$/i.exec(t);
  if (m) { const n = has(m[2]); if (n) return { do: "add", name: n, step: cap(m[1].replace(/^["']|["']$/g, "")) }; }
  m = /^(?:take|remove|drop|delete)\s+(.+?)\s+(?:off|from|out of)(?: of)?\s+(?:my |the |our )?(.+?)$/i.exec(t);
  if (m) { const n = has(m[2]); if (n) return { do: "take", name: n, step: m[1] }; }
  m = /^what(?:'s| is)(?: (?:left|next|still open))? (?:on|for|in) (?:my |the |our )?(.+)$/i.exec(t) ?? /^(?:is|are) (?:my |the |our )?(.+?) (?:done|finished|complete)(?: yet)?$/i.exec(t) ?? /^did i (?:do|finish) (?:my |the |our )?(.+?)(?: yet| today)?$/i.exec(t);
  if (m) { const n = has(m[1]); if (n && (/check ?list|rounds?$/i.test(m[1]) || keyOf(m[1]) === keyOf(n) || /^what(?:'s| is) (?:left|next|still)/i.test(t))) return { do: "left", name: n }; }
  m = /^(?:(?:open|start|begin|show|pull up|do|run|let'?s do|time for)(?: me)?\s+)?(?:my |the |our )?(.+?)$/i.exec(t);
  if (m) { const n = has(m[1]); if (n && (keyOf(m[1]) === keyOf(n) || /^(?:open|start|begin|show|pull up|do|run|let|time)/i.test(t))) return { do: "open", name: n }; }
  return null;
}
/** "Sundays, when the shift starts" */
export function whenWords(l: Pick<CheckList, "days" | "at">): string {
  if (l.at === "ask" || !l.days.length) return "When you open it";
  const d = l.days.length === 7 ? "Every day" : l.days.length === 5 && [1, 2, 3, 4, 5].every((x) => l.days.includes(x)) ? "Weekdays" : [...l.days].sort((a, b) => a - b).map((x) => cap(DAYS[x]).slice(0, l.days.length > 2 ? 3 : 9) + (l.days.length > 2 ? "" : "s")).join(l.days.length === 2 ? " and " : ", ");
  return `${d}, ${l.at === "start" ? "when the shift starts" : l.at === "end" ? "an hour before the shift ends" : `at ${shortTime(l.at)}`}`;
}
export async function makeList(n: NewList): Promise<{ list: CheckList; was: CheckList | null; undo: () => Promise<void> }> {
  const same = listNamed(n.name, await listStore.all());
  const exact = same && keyOf(same.name) === keyOf(n.name) ? same : null;
  const list: CheckList = exact
    ? { ...exact, steps: stepsFrom(n.steps.join("\n"), exact.steps) }
    : { id: newId(), name: n.name, steps: stepsFrom(n.steps.join("\n")), days: n.days, at: n.at, buzz: n.at !== "ask" && n.days.length > 0, made: Date.now() };
  return { list, was: exact, undo: await listStore.save(list) };
}
/** Ready-made ones to start from (he changes the words). */
export const STARTERS: NewList[] = [
  { name: "Building rounds", days: [], at: "ask", steps: ["Walk the hallways and restrooms", "Lights and exit signs", "Doors close and latch", "Heat and thermostats", "Look for leaks", "Trash", "Walks and entrances clear"] },
  { name: "Sunday open", days: [0], at: "start", steps: ["Unlock the doors", "Lights on", "Heat set", "Restrooms stocked", "Walks clear and salted", "Quick walk of every room"] },
  { name: "Saturday close", days: [6], at: "end", steps: ["Every room empty", "Restrooms checked", "Trash out", "Heat set back", "Lights off", "Doors locked", "Alarm set"] },
];
