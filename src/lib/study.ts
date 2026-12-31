/* Study planner (Dec 26, X4). "Greek paper due January 9, about 6 hours": Perch works out how many of his Study times that
   is, gives each evening one thing, and works it out again every day, so a missed night just moves things along. When it
   won't fit it says so early, while there's still time to do something. The deadline itself is a task (due that day), so
   Head shows it and checking it off ends the plan. Each plan is its own saved row ("study:<id>"). */
import { db, type Block } from "./db";
import { itemStore, newId, type Item } from "./items";
import { addDays, minutes, nowHHMM, today as todayKey } from "./time";
import { loadDay, onAnyBlockDone } from "./river";
import { blocksFor, dowOf, loadWeek, weekKeyOf, type Week } from "./week";
import { dayRef, durMin } from "./talk-words";

export interface StudyPlan extends Item {
  title: string; due: string; mins: number; made: number;
  taskId: string | null;
  log: { day: string; mins: number; block?: string }[]; // what he did (block: the Study time it was; opened again, it doesn't count)
  missed?: string[];                          // evenings he said didn't happen (so it stops asking)
  off?: boolean;
}
export const studyStore = itemStore<StudyPlan>("study");
export const doneMins = (p: StudyPlan) => p.log.reduce((n, x) => n + x.mins, 0);
export const leftMins = (p: StudyPlan) => Math.max(0, p.mins - doneMins(p));

/* ---------- his Study times ---------- */
export interface Slot { day: string; mins: number; start: string; end: string; id?: string; past?: boolean; key: string }
const len = (a: string, b: string | null) => Math.max(15, b ? minutes(b) - minutes(a) : 45);
/** Every Study time on a day: what's on the day when it's laid out (moved, skipped or added), else his usual week. */
export async function slotsOn(day: string, w: Week): Promise<Slot[]> {
  const all = (await loadDay(day)).filter((b) => b.status !== "skipped");
  const extraOf = (b: { source_id?: string | null }) => ((b.source_id ?? "").startsWith("study:") ? b.source_id!.slice(6) : null);
  const slot = (b: (typeof all)[number], key: string): Slot => ({ day, mins: len(b.start, b.end), start: b.start, end: b.end ?? "", id: b.id, key });
  const extra = all.filter((b) => extraOf(b)).map((b) => slot(b, extraOf(b)!)); // time he set aside for one plan
  // On the day already (moved, done…): that. Taken off by him: none. Not there yet, or only set aside by Perch: his usual evening (Dec 30:
  // Study waits for a yes, and a plan is one, so it lands by itself while there's a paper due).
  const rows = (await db.blocks.where("day").equals(day).toArray()).filter((b) => weekKeyOf(b) === "study"), on = all.filter((b) => weekKeyOf(b) === "study");
  const usual = on.length ? on.map((b) => slot(b, "")) : rows.some((b) => !(b.deleted_at && b.left)) || (await db.settings.get("swap:" + day))?.value ? []
    : blocksFor(w, day).filter((b) => b.key === "study").map((b) => ({ day, mins: len(b.start, b.end ?? null), start: b.start, end: b.end ?? "", key: "" }));
  return [...extra, ...usual];
}

/* ---------- who gets which evening (pure, for tests) ---------- */
export interface Turn { day: string; plan: string; n: number; of: number; mins: number; id?: string; start: string; end: string }
export interface Spread { turns: Turn[]; short: Map<string, number>; spare: Map<string, number> }
/** One thing an evening. The one with the least room to spare goes first; the last evening is the day before it's due. */
export function spread(plans: StudyPlan[], slots: Slot[], today: string): Spread {
  const left = new Map(plans.map((p) => [p.id, leftMins(p)]));
  const usable = (p: StudyPlan, s: Slot) => (s.day < p.due || (p.due === today && s.day === today)) && (!s.key || s.key === p.id);
  const turns: Turn[] = [];
  const ahead = [...slots].sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  ahead.forEach((s, i) => {
    const want = plans.filter((p) => left.get(p.id)! > 0 && usable(p, s));
    if (!want.length) return;
    const room = (p: StudyPlan) => ahead.slice(i).filter((x) => usable(p, x)).reduce((n, x) => n + x.mins, 0) - left.get(p.id)!;
    want.sort((a, b) => room(a) - room(b) || a.due.localeCompare(b.due) || a.made - b.made);
    const p = want[0];
    left.set(p.id, Math.max(0, left.get(p.id)! - s.mins));
    turns.push({ day: s.day, plan: p.id, n: 0, of: 0, mins: s.mins, id: s.id, start: s.start, end: s.end });
  });
  for (const p of plans) { const mine = turns.filter((t) => t.plan === p.id), before = p.log.length; mine.forEach((t, i) => { t.n = before + i + 1; t.of = before + mine.length; }); }
  const short = new Map(plans.filter((p) => left.get(p.id)! > 0).map((p) => [p.id, left.get(p.id)!]));
  const spare = new Map(plans.map((p) => [p.id, ahead.filter((s) => usable(p, s)).length - turns.filter((t) => t.plan === p.id).length]));
  return { turns, short, spare };
}

/* ---------- live ---------- */
export async function activePlans(today = todayKey()): Promise<StudyPlan[]> {
  const all = (await studyStore.all()).filter((p) => !p.off);
  const out: StudyPlan[] = [];
  for (const p0 of all) {
    const p = await honest(p0);
    const t = p.taskId ? await db.tasks.get(p.taskId) : null; if (!p.taskId || (t && t.status === "open")) out.push(t?.due && t.due !== p.due ? { ...p, due: t.due } : p);
  }
  return out.filter((p) => p.due >= today && leftMins(p) > 0);
}
/** The log without evenings he undid (a Study time marked done, then opened again). */
async function honest(p: StudyPlan): Promise<StudyPlan> {
  if (!p.log.some((x) => x.block)) return p;
  const bs = await db.blocks.bulkGet(p.log.map((x) => x.block ?? ""));
  return { ...p, log: p.log.filter((x, i) => !x.block || !bs[i] || bs[i]!.status !== "open") };
}
export interface StudyView { plans: StudyPlan[]; spread: Spread; ask: { plan: StudyPlan; turn: Turn } | null }
/** Everything the screens need: who studies what when, and an evening that went by with no word. */
export async function studyView(today = todayKey(), nowMin = minutes(nowHHMM())): Promise<StudyView> {
  const plans = await activePlans(today);
  const none: StudyView = { plans, spread: { turns: [], short: new Map(), spare: new Map() }, ask: null };
  if (!plans.length) return none;
  const w = await loadWeek();
  const last = plans.map((p) => p.due).sort().at(-1)!;
  const slots: Slot[] = [];
  for (let d = today, n = 0; d <= last && n < 120; d = addDays(d, 1), n++) slots.push(...(await slotsOn(d, w)));
  const logged = new Set(plans.flatMap((p) => p.log.map((x) => x.day)));
  const over = (s: Slot) => s.day === today && !!s.end && minutes(s.end) <= nowMin;
  const open = slots.filter((s) => !(s.day === today && logged.has(today)) && !over(s));
  // Last night's (or tonight's, once it's over): did it happen? Asked until the next one starts.
  let ask: StudyView["ask"] = null;
  const y = addDays(today, -1);
  for (const [day, past] of [[today, slots.filter(over)], [y, nowMin < 17 * 60 ? await slotsOn(y, w) : []]] as [string, Slot[]][]) {
    if (ask || !past.length || logged.has(day)) continue;
    const then = spread(plans.filter((p) => p.made < new Date(`${day}T${past[0].end || "20:15"}:00`).getTime() && !p.missed?.includes(day)), [...past, ...open], day);
    const t = then.turns.find((x) => x.day === day), p = t && plans.find((x) => x.id === t.plan);
    if (t && p) ask = { plan: p, turn: t };
  }
  return { plans, spread: spread(plans, open, today), ask };
}
/** "Greek paper" for tonight's Study time, by the block's id or the day. */
export const turnFor = (v: StudyView | null | undefined, day: string, id?: string): { t: Turn; p: StudyPlan } | null => {
  const t = v?.spread.turns.find((x) => x.day === day && (!id || !x.id || x.id === id));
  const p = t && v!.plans.find((x) => x.id === t.plan);
  return t && p ? { t, p } : null;
};

export async function logStudy(id: string, day: string, mins: number, block?: string): Promise<() => Promise<void>> {
  const p = await studyStore.get(id);
  if (!p) return async () => undefined;
  return studyStore.save({ ...p, log: [...p.log.filter((x) => !block || x.block !== block), { day, mins, ...(block ? { block } : {}) }], missed: (p.missed ?? []).filter((d) => d !== day) });
}
/** A Study time finished on Today (or by "done with study") counts for whatever was up that evening. */
export async function studyBlockDone(b: Block): Promise<void> {
  if (weekKeyOf(b) !== "study" && !(b.source_id ?? "").startsWith("study:")) return;
  const v = await studyView(b.day, 0); // as the evening began, so tonight's turn is still tonight's
  const x = turnFor(v, b.day, b.id);
  if (x) await logStudy(x.p.id, b.day, x.t.mins, b.id);
}
export function startStudy(): void { onAnyBlockDone(studyBlockDone); }

export async function missStudy(id: string, day: string): Promise<() => Promise<void>> {
  const p = await studyStore.get(id);
  return p ? studyStore.save({ ...p, missed: [...(p.missed ?? []), day].slice(-30) }) : async () => undefined;
}

export async function makePlan(title: string, due: string, mins: number): Promise<{ plan: StudyPlan; was: StudyPlan | null; undo: () => Promise<void> }> {
  const H = await import("../head/store");
  const same = (await activePlans()).find((p) => p.title.toLowerCase() === title.toLowerCase()) ?? null;
  if (same) {
    const backs = [await studyStore.save({ ...same, due, mins: Math.max(mins, doneMins(same)) })];
    if (same.taskId) backs.push(await H.updateTask(same.taskId, { due, est: mins }));
    return { plan: { ...same, due, mins }, was: same, undo: async () => { for (const b of backs) await b(); } };
  }
  // The deadline: a task he may have already ("Paper due January 9"), else a new one.
  const key = title.toLowerCase();
  const have = (await db.tasks.where("status").equals("open").toArray()).find((t) => t.title.toLowerCase() === key || (t.due === due && (t.title.toLowerCase().includes(key) || key.includes(t.title.toLowerCase()))));
  const backs: (() => Promise<void>)[] = [];
  let taskId: string;
  if (have) { taskId = have.id; backs.push(await H.updateTask(have.id, { due, est: mins })); }
  else { const t = await H.createTask({ title, due, est: mins }); taskId = t.id; backs.push(async () => { await H.deleteTask(t.id); }); }
  const plan: StudyPlan = { id: newId(), title, due, mins, made: Date.now(), taskId, log: [] };
  backs.unshift(await studyStore.save(plan));
  return { plan, was: null, undo: async () => { for (const b of backs) await b(); } };
}

/* ---------- words (pure) ---------- */
export const SCHOOL = /\b(paper|essay|quiz|quizzes|test|exam|midterm|final|finals|homework|assignment|reading|readings|chapters?|presentation|sermon|project|thesis|discussion post|lesson|memory verses?|greek|hebrew|class|study|studying)\b/i;
const DURATION = /\b(?:about|around|roughly|maybe|probably|like|another)?\s*((?:\d+(?:\.\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|a couple(?: of)?|a few|half an?)\s*(?:hours?|hrs?|minutes?|mins?)(?: and a half)?)\b(?:\s+of\s+(?:work|study(?:ing)?|reading|writing|prep))?/i;
const WORDNUM: Record<string, number> = { seven: 7, eight: 8, nine: 9, twelve: 12 };
export function howLong(t: string): number | null {
  const m = DURATION.exec(t);
  if (!m) return null;
  const s = m[1].toLowerCase();
  if (/^half an?\s+hour/.test(s)) return 30;
  const w = /^(seven|eight|nine|twelve)\s*(h|m)/.exec(s);
  if (w) return WORDNUM[w[1]] * (w[2] === "h" ? 60 : 1);
  return durMin(s);
}
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** The day he named, on or after today, and the words without it. */
export function dueDay(t: string, today: string): { day: string; rest: string } | null {
  const m = new RegExp(`\\b(?:(?:is |are )?(?:due|by|for|before|on) )*(?:the )?(${MONTHS})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i").exec(t) ?? null;
  const cut = (i: number, n: number) => (t.slice(0, i) + " " + t.slice(i + n)).replace(/\s+/g, " ").trim();
  if (m) {
    const mo = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[1].slice(0, 3).toLowerCase()) / 3 + 1, d = +m[2];
    if (d < 1 || d > 31) return null;
    const k = (y: number) => `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const day = k(+today.slice(0, 4)) >= today ? k(+today.slice(0, 4)) : k(+today.slice(0, 4) + 1);
    return { day, rest: cut(m.index, m[0].length) };
  }
  const low = t.toLowerCase(), r = dayRef(low, today);
  if (!r.day) return null;
  const w = /\b(?:(?:is |are )?(?:due|by|for|before|on) )*(?:(?:this|next) )?(?:tonight|today|tomorrow|(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?)\b/i.exec(t);
  return { day: r.day, rest: w ? cut(w.index, w[0].length) : t };
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Greek paper due January 9, about 6 hours": what, by when, how long. */
export function studySaid(said: string, today: string): { title: string; due: string; mins: number | null } | null {
  const t = said.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  if (/\?$/.test(t) || t.split(" ").length > 26 || !SCHOOL.test(t) || /^(?:please )?(?:block|set aside|hold|save|book|remind)\b/i.test(t)) return null;
  const mins = howLong(t);
  const body = mins ? t.replace(DURATION, " ") : t;
  const d = dueDay(body, today);
  if (!d) return null;
  const plan = /\b(study plan|plan (?:out )?(?:my |the )?|study time|studying|study for)\b/i.test(t);
  if (!mins && !plan) return null;
  if (!mins && !/\b(due|by|before|for)\b/i.test(t)) return null;
  if (mins && !/\b(due|by|before|for|takes?|take|need|hours?|hrs?)\b/i.test(t)) return null;
  const title = d.rest.replace(/\b(?:and|which|that|it)\s+(?:it\s+)?(?:will|should|might|may|probably|is going to|'ll)\b(?:\s+(?:probably|take|need|be))*/gi, " ").replace(/^(?:i(?:'ve got| have| need|'ll need)?|we have|there'?s|make|plan|start|set up|help me)\s+(?:to\s+|out\s+)?/i, "").replace(/\b(?:a |my )?study plan (?:for|on)\b|\bstudy(?:ing)? (?:for|on)\b|\bplan (?:out )?/gi, " ")
    .replace(/\b(?:it'?ll|it will|that'?ll|should|gonna|going to|probably)?\s*(?:take|takes|need|needs|is|are|of work|total|worth|left)\b(?=[\s,]*$|[\s,]*(?:me|about|for)?[\s,]*$)/gi, " ").replace(/\b(?:it'?ll|it will|it'?s|i think|and|for|on|due|which|that)\b[\s,]*$/gi, " ").replace(/\b(?:it'?ll take|it will take|i need|need|takes?|due)\b/gi, " ")
    .replace(/^[\s,]*(?:for|on|the|my|a|an|to finish|to write|to do|finish|write|do)\s+/i, "").replace(/^(?:the|my|a|an)\s+/i, "").replace(/[\s,;-]+$/g, "").replace(/\s+,/g, ",").replace(/\s+/g, " ").trim();
  if (!title || title.length > 60) return null;
  return { title: cap(title), due: d.day, mins };
}
/** "Block 2 hours Friday for the paper", "set aside an hour tomorrow at 2 for the shed roof". */
export function blockSaid(said: string, today: string): { what: string; day: string; mins: number; rest: string } | null {
  const t = said.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  const m = /^(?:please )?(?:can you )?(?:block|set aside|hold|save|book)(?: off| out| me)?\s+(.+)$/i.exec(t);
  const mins = m ? howLong(m[1]) : null;
  if (!m || !mins || mins > 8 * 60) return null;
  const body = m[1].replace(DURATION, " ").replace(/\s+/g, " ").trim();
  const f = /\b(?:for|to(?: work on| do| finish)?|on)\s+(?!(?:sun|mon|tue|wed|thu|fri|sat|today|tomorrow|tonight|january|february|march|april|may|june|july|august|september|october|november|december)\w*\b)(.+)$/i.exec(body);
  if (!f) return null;
  const inWhat = dueDay(f[1], today), before = dueDay(body.slice(0, f.index), today);
  const what = (inWhat ? inWhat.rest : f[1]).replace(/\s+at\s+\d.*$/i, "").replace(/^(?:the|my)\s+/i, "").trim();
  return what ? { what: cap(what), day: before?.day ?? inWhat?.day ?? today, mins, rest: `${before ? before.rest : body.slice(0, f.index)} ${inWhat ? inWhat.rest : f[1]}` } : null;
}
/** "I studied an hour on the paper", "studied 45 minutes". */
export function studiedSaid(said: string): { mins: number; what: string | null } | null {
  const t = said.replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  const m = /^(?:i |i've |i have )?(?:just )?(?:studied|worked on|spent|put in|did|read)\b(.*)$/i.exec(t);
  const mins = m ? howLong(t) : null;
  if (!m || !mins) return null;
  if (!/\b(?:studied|study|studying)\b/i.test(t) && !SCHOOL.test(t)) return null;
  const rest = m[1].replace(DURATION, " ").replace(/\b(?:on|for|of|studying|working|in|the|my|today|tonight|last night|yesterday|a|an|some|more)\b/gi, " ").replace(/\s+/g, " ").trim();
  return { mins, what: rest || null };
}
export const hoursWord = (m: number): string => (m < 60 ? `${m} minutes` : m % 60 === 0 ? `${m / 60} ${m === 60 ? "hour" : "hours"}` : m % 60 === 30 ? `${Math.floor(m / 60)}½ hours` : `${Math.floor(m / 60)}h ${m % 60}m`);
