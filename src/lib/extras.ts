/* Extras (Dec 30). His words: "I haven't worked out since we started this. So how can we design it about what I'm actually doing? And
   allowing the fluff to be accepted the night before?" Devotional, study, the gym, winding down, and anything of his own: good things
   that wait for a yes. The night before (Close the day, or Today after supper) he taps the ones he wants and they're on tomorrow, in
   their stretch, no clock. One he never picks stops asking after two weeks and waits under "More"; the gym starts there.
   A yes is a block like any other ("2026-12-31|study"), so Talk, the bird and the study plan all know it. */
import { db, type Block, type Kind } from "./db";
import { addBlock, completeBlock, patchBlock, softDelete, type Undo } from "./river";
import { setWithUndo } from "./settings";
import { addDays, minutes, today as todayKey } from "./time";
import { blocksFor, dowOf, loadWeek, saveWeek, weekSourceId, type Week, type WeekBlock } from "./week";
import { newId } from "./items";
import { taskIcon } from "../ui/colors";
import { cut } from "./text";

export type When = "morning" | "day" | "evening";
export interface Extra { key: string; title: string; icon: string; kind: Kind; at: string; mins: number; part: When; mine?: boolean }
interface Seen { last?: string; since?: string; rest?: boolean }
export interface ExtrasSaved { v: 1; s: Record<string, Seen>; mine: Extra[] }
const KEY = "extras", EMPTY: ExtrasSaved = { v: 1, s: {}, mine: [] };
export const TRY_DAYS = 14; // offered this long without a yes, it rests

export const BUILT_IN: Extra[] = [
  { key: "morning", title: "Devotional", icon: "morning", kind: "head", at: "06:00", mins: 20, part: "morning" },
  { key: "gym", title: "Gym", icon: "lift", kind: "body", at: "06:15", mins: 60, part: "morning" },
  { key: "study", title: "Study", icon: "study", kind: "head", at: "19:30", mins: 45, part: "evening" },
  { key: "wind", title: "Wind down", icon: "sleep", kind: "life", at: "21:30", mins: 30, part: "evening" },
];
/** These wait under "More" until he asks for them. */
const RESTING = new Set(["gym", "wind"]);
/** Names the old week used for them. */
const OLD = new Set(["Morning", "Drive to the gym"]);

export const readExtras = (v: unknown): ExtrasSaved => { const x = v as Partial<ExtrasSaved> | null | undefined; return x && x.v === 1 ? { v: 1, s: x.s ?? {}, mine: Array.isArray(x.mine) ? x.mine : [] } : EMPTY; };
export async function loadExtras(): Promise<ExtrasSaved> { return readExtras((await db.settings.get(KEY))?.value); }
const save = async (f: (x: ExtrasSaved) => ExtrasSaved): Promise<Undo> => setWithUndo(KEY, f(await loadExtras()));

const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** Has it stopped asking? His own word on it first; else the ones that start quiet, and the ones he's passed on for two weeks. */
export function resting(x: ExtrasSaved, key: string, today: string): boolean {
  const s = x.s[key];
  if (s?.rest != null) return s.rest;
  if (s?.last && gap(s.last, today) <= TRY_DAYS) return false;
  if (RESTING.has(key)) return true;
  const from = s?.last ?? s?.since;
  return !!from && gap(from, today) > TRY_DAYS;
}

/** His extras with this day's usual times (his week's, when he's set one). */
export function extrasFor(x: ExtrasSaved, w: Week, day: string, wake: string): (Extra & { auto: boolean })[] {
  const on = blocksFor(w, day);
  return [...BUILT_IN, ...x.mine].map((e) => {
    const b = on.find((o) => o.key === e.key && !o.gym), timed = b && (e.key !== "morning" || (!!b.auto && !b.loose)); // the devotional is first thing, whenever that is, unless he gave it a time
    const at = timed ? b.start : e.key === "morning" ? wake : e.key === "gym" ? plus(wake, 15) : e.at;
    return { ...e, title: b && !OLD.has(b.title) ? b.title : e.title, at, mins: timed ? Math.max(10, minutes(b.end) - minutes(b.start)) : e.mins, auto: !!b?.auto };
  });
}

export interface Offer extends Extra { block: Block | null; auto: boolean; rest: boolean }
/** What to offer for a day: the ones he might want, then the ones that rest. `nowMin`: how late it is, for today. */
export async function offers(day: string, wake: string, nowMin: number | null = null, today = todayKey()): Promise<{ front: Offer[]; more: Offer[] }> {
  const [x, w, there] = await Promise.all([loadExtras(), loadWeek(), db.blocks.where("day").equals(day).toArray()]);
  const all = extrasFor(x, w, day, wake).map((e): Offer => ({ ...e, block: there.find((b) => b.source_id === weekSourceId(day, e.key) && !b.deleted_at && b.status !== "skipped") ?? null, rest: resting(x, e.key, today) }));
  const late = (e: Extra) => nowMin != null && (e.part === "morning" ? nowMin >= 11 * 60 : nowMin >= 21 * 60); // too late today to ask
  const shown = all.filter((e) => e.block || !late(e));
  // The ones he's really been doing come first.
  const lately = (e: Offer) => x.s[e.key]?.last ?? "";
  const front = shown.filter((e) => e.block || !e.rest).sort((a, b) => lately(b).localeCompare(lately(a)) || minutes(a.at) - minutes(b.at));
  return { front, more: shown.filter((e) => !front.includes(e)) };
}

const plus = (hhmm: string, m: number) => { const t = Math.min(minutes(hhmm) + m, 23 * 60 + 59); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

/** Yes to one. It lands in its stretch with no clock, unless he says when. One he took off earlier comes back as the same one. */
export async function takeExtra(day: string, key: string, wake: string, where: { at?: string; loose?: Block["loose"] } = {}): Promise<{ id: string; title: string; undo: Undo } | null> {
  const [x, w] = [await loadExtras(), await loadWeek()], e = extrasFor(x, w, day, wake).find((o) => o.key === key);
  if (!e) return null;
  const at = where.at ?? e.at, loose = where.loose !== undefined ? where.loose : "in", sid = weekSourceId(day, key), t = new Date().toISOString();
  const old = (await db.blocks.where("day").equals(day).toArray()).filter((b) => b.source_id === sid).sort((a, b) => Number(!!a.deleted_at) - Number(!!b.deleted_at) || b.updated_at.localeCompare(a.updated_at))[0];
  let id: string, back: Undo;
  if (old) {
    const steps = await db.steps.where("block_id").equals(old.id).toArray();
    id = old.id;
    await db.blocks.update(old.id, { title: e.title, start: at, end: plus(at, e.mins), loose, deleted_at: null, left: false, auto: false, status: "open", done_at: null, updated_at: t });
    back = async () => { const n = new Date().toISOString(); await db.blocks.put({ ...old, updated_at: n }); await db.steps.bulkPut(steps.map((s) => ({ ...s, updated_at: n }))); };
  } else {
    const r = await addBlock({ day, start: at, end: plus(at, e.mins), kind: e.kind, icon: e.icon, title: e.title, steps: [], source_type: "week", source_id: sid, loose });
    id = r.id; back = async () => { await r.undo(); };
  }
  const unsay = await save((s) => ({ ...s, s: { ...s.s, [key]: { ...s.s[key], last: day, rest: false } } }));
  return { id, title: e.title, undo: async () => { await back(); await unsay(); } };
}
/** Changed his mind: off that day. */
export async function dropExtra(day: string, key: string): Promise<Undo> {
  const b = (await db.blocks.where("day").equals(day).toArray()).find((o) => o.source_id === weekSourceId(day, key) && !o.deleted_at);
  return b ? softDelete(b.id) : async () => undefined;
}

/** Did one (the devotional, ticked in the Morning): its line on the day follows. Nothing on the day, nothing to tick. */
export async function tickExtra(day: string, key: string, on: boolean): Promise<void> {
  const b = (await db.blocks.where("day").equals(day).toArray()).find((o) => o.source_id === weekSourceId(day, key) && !o.deleted_at);
  if (!b || (b.status === "done") === on) return;
  if (on) await completeBlock(b.id, true); else await patchBlock(b.id, { status: "open", done_at: null });
}

/** Offer it, or let it rest under "More". */
export const setRest = (key: string, rest: boolean, today = todayKey()): Promise<Undo> => save((x) => ({ ...x, s: { ...x.s, [key]: { ...x.s[key], rest, ...(rest ? {} : { since: today }) } } }));
/** One of his own: "Walk with Abby", in the evening. */
export async function addMine(title: string, part: When): Promise<{ key: string; undo: Undo }> {
  const t = cut(title.trim().replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase()), 48), key = `x:${newId()}`;
  const e: Extra = { key, title: t, icon: taskIcon(t), kind: "life", at: part === "morning" ? "06:30" : part === "evening" ? "19:15" : "12:00", mins: 30, part, mine: true };
  return { key, undo: await save((x) => ({ ...x, mine: [...x.mine, e], s: { ...x.s, [key]: { since: todayKey(), rest: false } } })) };
}
export async function removeMine(key: string): Promise<Undo> {
  const w = await loadWeek(), off = await save((x) => ({ ...x, mine: x.mine.filter((e) => e.key !== key) }));
  const back = w.days.some((d) => d.some((b) => b.key === key)) ? await saveWeek({ v: 1, days: w.days.map((d) => d.filter((b) => b.key !== key)) }, todayKey()) : null;
  return async () => { await back?.(); await off(); };
}

/** "Every Tuesday, no need to ask": it lands by itself on those weekdays. */
export async function setAuto(key: string, dow: number, on: boolean, wake: string, at?: string): Promise<Undo> {
  const w = await loadWeek(), x = await loadExtras(), today = todayKey();
  let day = today; while (dowOf(day) !== dow) day = addDays(day, 1);
  const e = extrasFor(x, w, day, wake).find((o) => o.key === key);
  if (!e) return async () => undefined;
  const from = at ?? e.at, entry: WeekBlock = { key, start: from, end: plus(from, e.mins), title: e.title, icon: e.icon, kind: e.kind, auto: on, loose: !at };
  const days = w.days.map((d, i) => (i !== dow ? d : d.some((b) => b.key === key && !b.gym) ? d.map((b) => (b.key === key && !b.gym ? { ...b, auto: on, title: e.title, ...(at ? { start: at, end: plus(at, e.mins), loose: false } : { loose: b.loose ?? true }) } : b)) : [...d, entry]));
  // Taken off tonight's or tomorrow's a moment ago, and now "every Thursday": his newer word wins.
  if (on) for (const d of [today, addDays(today, 1)]) if (dowOf(d) === dow) for (const b of await db.blocks.where("day").equals(d).toArray()) if (b.source_id === weekSourceId(d, key) && b.deleted_at && b.status !== "done") await db.blocks.update(b.id, { left: true });
  const undo = await saveWeek({ v: 1, days }, today);
  return async () => { // and what landed because of it goes, on the days it isn't every week any more
    await undo(); const back = await loadWeek();
    for (const b of await db.blocks.where("day").aboveOrEqual(today).toArray()) if (b.auto && !b.deleted_at && b.status === "open" && b.source_id === weekSourceId(b.day, key) && !blocksFor(back, b.day).some((o) => o.key === key && !!o.auto)) await softDelete(b.id);
  };
}
export const autoDays = (w: Week, key: string): boolean[] => w.days.map((d) => d.some((b) => b.key === key && !!b.auto));

/** The first time they're offered starts the two weeks. */
export async function startAsking(today = todayKey()): Promise<void> {
  const x = await loadExtras(), fresh = BUILT_IN.filter((e) => !RESTING.has(e.key) && !x.s[e.key]?.since && !x.s[e.key]?.last);
  if (fresh.length) await save((o) => ({ ...o, s: { ...o.s, ...Object.fromEntries(fresh.map((e) => [e.key, { ...o.s[e.key], since: today }])) } }));
}
