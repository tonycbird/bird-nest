/* Job money (Dec 29, his pick #5). Every dollar he earns on the side gets a job of its own when it lands: taxes held first,
   then cards, savings and hunting, split the way he picked once. Materials come back to him whole. Perch counts and reminds;
   he makes the transfer. Cents everywhere, and the parts always add up to the labor. */
import { useLiveQuery } from "dexie-react-hooks";
import { itemStore, newId, type Item } from "./items";
import { setWithUndo, useSetting } from "./settings";
import { db } from "./db";
import { dayKey } from "./dayKey";
import { today as todayKey } from "./time";
import { jobStore, labor, nameOfJob, partsSum, stage, usd, type Job } from "./jobs";

export type Pot = "tax" | "cards" | "savings" | "hunting";
export const POTS: Pot[] = ["tax", "cards", "savings", "hunting"];
export const POT_NAME: Record<Pot, string> = { tax: "Taxes", cards: "Cards", savings: "Savings", hunting: "Hunting" };
export interface SplitPlan { tax: number; cards: number; savings: number; hunting: number; ok: boolean } // tax: % of labor; the rest: % of what's left; ok: he's seen it and said yes
export const SPLIT0: SplitPlan = { tax: 25, cards: 60, savings: 20, hunting: 20, ok: false };
export const useSplit = () => useSetting<SplitPlan>("jobsplit", SPLIT0);
export const splitPlan = async (): Promise<SplitPlan> => ({ ...SPLIT0, ...((await db.settings.get("jobsplit"))?.value as SplitPlan | undefined) });
export async function saveSplit(x: Partial<SplitPlan>): Promise<() => Promise<void>> { return setWithUndo("jobsplit", { ...(await splitPlan()), ...x }); }

export interface JobSplit { labor: number; back: number; cents: Record<Pot, number>; moved: Partial<Record<Pot, number>>; day: string } // moved: when he said he'd moved it
/** Taxes come off the top (rounded up a little); the rest goes by percent in whole dollars, and what's over lands on the biggest
    share. No cards left to pay? Theirs goes to savings. */
export function splitOf(laborCents: number, p: SplitPlan, cards = true): Record<Pot, number> {
  const whole = laborCents >= 2000 ? 100 : 1, near = (n: number) => Math.round(n / whole) * whole;
  const tax = Math.min(laborCents, Math.ceil((laborCents * p.tax) / 100 / whole - 1e-9) * whole), rest = laborCents - tax, sum = p.cards + p.savings + p.hunting || 1;
  const pct = { cards: cards ? p.cards : 0, savings: cards ? p.savings : p.savings + p.cards, hunting: p.hunting }, ks = ["cards", "savings", "hunting"] as const, big = ks.reduce((a, k) => (pct[k] > pct[a] ? k : a));
  const out = { tax, cards: 0, savings: 0, hunting: 0 }; let used = 0;
  for (const k of ks) if (k !== big) { out[k] = Math.min(rest - used, near((rest * pct[k]) / sum)); used += out[k]; }
  out[big] = rest - used;
  return out;
}
/** Two shares move against each other so the three always make 100. */
export function shift(p: SplitPlan, k: "cards" | "savings" | "hunting", by: number): SplitPlan {
  const order = (["cards", "savings", "hunting"] as const).filter((x) => x !== k).sort((a, b) => p[b] - p[a]), n = { ...p }; let d = Math.max(-p[k], Math.min(100 - p[k], by)); n[k] += d;
  for (const o of order) { const t = Math.max(-n[o], Math.min(100 - n[o], -d)); n[o] += t; d += t; }
  return n;
}
/** "Hold $75 for taxes. Then $135 to cards, $45 to savings, $45 to hunting." */
export function splitWords(c: Record<Pot, number>, back = 0): string {
  const rest = (["cards", "savings", "hunting"] as const).filter((k) => c[k] > 0).map((k) => `${usd(c[k])} to ${POT_NAME[k].toLowerCase()}`);
  return [c.tax ? `Hold ${usd(c.tax)} for taxes.` : "", rest.length ? `${c.tax ? "Then " : ""}${rest.join(", ")}.`.replace(/^./, (x) => x.toUpperCase()) : "", back ? `${usd(back)} for materials is yours back.` : ""].filter(Boolean).join(" ");
}
export const toMove = (j: Job): Pot[] => (j.split ? POTS.filter((k) => j.split!.cents[k] > 0 && !j.split!.moved[k]) : []);
export const stillToMove = (all: Job[]) => all.filter((j) => stage(j) === "paid" && toMove(j).length > 0);

/* ---------- getting paid ---------- */
const cardsOpen = async () => { const { debtStore } = await import("./debt"); const ds = (await debtStore.all()).filter((d) => d.kind === "card"); return !ds.length || ds.some((d) => d.balance > 0.5); }; // none kept yet: he has them, so the share stays
/** Paid: the job is closed, and its labor is split. */
export async function gotPaid(id: string, now = Date.now()): Promise<{ job: Job; undo: () => Promise<void> } | null> {
  const was = await jobStore.get(id); if (!was) return null;
  const l = labor(was, now), split: JobSplit = was.split ?? { labor: l, back: partsSum(was), cents: splitOf(l, await splitPlan(), await cardsOpen()), moved: {}, day: todayKey() }, job: Job = { ...was, paidAt: now, split };
  return { job, undo: await jobStore.save(job) };
}
/** He changed the split: jobs with nothing moved yet follow it. */
export async function resplit(id: string): Promise<void> { const j = await jobStore.get(id); if (j?.split && !Object.keys(j.split.moved).length) await jobStore.save({ ...j, split: { ...j.split, cents: splitOf(j.split.labor, await splitPlan(), await cardsOpen()) } }); }
/** "Moved it." The cards' share also comes off the card that's first in line. */
export async function movedIt(id: string, k: Pot): Promise<{ undo: () => Promise<void>; words: string } | null> {
  const j = await jobStore.get(id); if (!j?.split || j.split.moved[k]) return null;
  const undo = await jobStore.save({ ...j, split: { ...j.split, moved: { ...j.split.moved, [k]: Date.now() } } }), cents = j.split.cents[k], back = [undo];
  let words = `${usd(cents)} to ${k === "tax" ? "taxes" : POT_NAME[k].toLowerCase()}.`;
  if (k === "cards") {
    const D = await import("./debt"), all = await D.cardsNow(), plan = await D.debtPlan(), t = D.payoff(all, D.monthlyOf(plan, all), plan.method, todayKey()).target;
    if (t) { const r = await D.payDebt(t.id, cents / 100, all, plan); if (r) { back.push(r.undo); words = `${usd(cents)} on ${t.name}. ${D.paidWords(r)}`; } }
  }
  return { words, undo: async () => { for (const u of back.reverse()) await u(); } };
}
/** Not moved after all. The cards' share goes back on the card it came off. */
export async function unmove(id: string, k: Pot): Promise<() => Promise<void>> {
  const j = await jobStore.get(id), when = j?.split?.moved[k]; if (!j?.split || !when) return async () => undefined;
  const moved = { ...j.split.moved }; delete moved[k];
  const back = [await jobStore.save({ ...j, split: { ...j.split, moved } })];
  if (k === "cards") { const undo = await (await import("./debt")).takeBack(j.split.cents[k] / 100, dayKey(new Date(when))); if (undo) back.push(undo); }
  return async () => { for (const u of back.reverse()) await u(); };
}

/* ---------- the pots ---------- */
export interface PotOut extends Item { pot: Pot; cents: number; what: string; day: string; made: number; in?: boolean } // money he spent from one (or added himself)
export const outStore = itemStore<PotOut>("potout");
export interface Goal { name: string; cents: number }
export const useGoals = () => useSetting<Partial<Record<Pot, Goal>>>("potgoals", {});
export async function setGoal(k: Pot, g: Goal | null): Promise<() => Promise<void>> { const was = ((await db.settings.get("potgoals"))?.value ?? {}) as Partial<Record<Pot, Goal>>, now = { ...was }; if (g) now[k] = g; else delete now[k]; return setWithUndo("potgoals", now); }
export interface PotLine { id: string; day: string; what: string; cents: number; out?: PotOut }
/** What's in each: what he's moved there, less what he's spent from it. */
export function potOf(k: Pot, jobs: Job[], outs: PotOut[]): { cents: number; waiting: number; lines: PotLine[] } {
  const inn = jobs.filter((j) => j.split?.moved[k]), wait = jobs.filter((j) => stage(j) === "paid" && j.split && j.split.cents[k] > 0 && !j.split.moved[k]), mine = outs.filter((o) => o.pot === k);
  const lines = [...inn.map((j) => ({ id: j.id, day: j.split!.day, what: nameOfJob(j), cents: j.split!.cents[k], at: j.split!.moved[k]! })), ...mine.map((o) => ({ id: o.id, day: o.day, what: o.what, cents: o.in ? o.cents : -o.cents, out: o, at: o.made }))].sort((a, b) => b.at - a.at).map(({ at: _at, ...x }) => x);
  return { cents: lines.reduce((n, l) => n + l.cents, 0), waiting: wait.reduce((n, j) => n + j.split!.cents[k], 0), lines };
}
export async function spendFrom(pot: Pot, cents: number, what: string, add = false): Promise<() => Promise<void>> { return outStore.save({ id: newId(), pot, cents, what: what.trim().replace(/^./, (c) => c.toUpperCase()) || (add ? "Added" : "Spent"), day: todayKey(), made: Date.now(), ...(add ? { in: true } : {}) }); }
export const usePots = () => useLiveQuery(async () => { const [j, o] = await Promise.all([jobStore.all(), outStore.all()]); return Object.fromEntries(POTS.map((k) => [k, potOf(k, j, o)])) as Record<Pot, ReturnType<typeof potOf>>; }, [], undefined);

/* ---------- what he's made ---------- */
export type Span = "month" | "lastmonth" | "year";
/** Labor on the jobs that paid in that stretch. Materials aren't earnings. */
export function madeIn(jobs: Job[], span: Span, today: string): { cents: number; jobs: number; held: number; label: string } {
  const y = +today.slice(0, 4), m = +today.slice(5, 7), key = span === "year" ? String(y) : span === "month" ? today.slice(0, 7) : m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const local = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, mine = jobs.filter((j) => j.paidAt && local(j.paidAt).startsWith(key));
  return { cents: mine.reduce((n, j) => n + (j.split?.labor ?? labor(j, j.paidAt!)), 0), jobs: mine.length, held: mine.reduce((n, j) => n + (j.split?.cents.tax ?? 0), 0), label: span === "year" ? "this year" : span === "month" ? "this month" : "last month" };
}
/** The next day estimated taxes are due to the IRS (Jan 15, Apr 15, Jun 15, Sep 15; a weekend slides to Monday). */
export function nextTaxDay(today: string): string {
  const y = +today.slice(0, 4), slide = (d: string) => { const t = new Date(d + "T12:00:00Z"), w = t.getUTCDay(); t.setUTCDate(t.getUTCDate() + (w === 6 ? 2 : w === 0 ? 1 : 0)); return t.toISOString().slice(0, 10); };
  return [`${y}-01-15`, `${y}-04-15`, `${y}-06-15`, `${y}-09-15`, `${y + 1}-01-15`].map(slide).find((d) => d >= today)!;
}
/** Once in a while, on Today: a quote nobody's answered in three days, or a finished job not paid in a week. One at a time. */
export function nudgeOf(jobs: Job[], today: string): { j: Job; kind: "quote" | "owed"; days: number } | null {
  const ago = (at: number) => Math.round((Date.parse(today) - Date.parse(new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 10))) / 864e5), ok = (j: Job) => !j.later || j.later <= today;
  const due = jobs.filter((j) => stage(j) === "owed" && ok(j) && ago(j.sentAt ?? j.doneAt!) >= 7).sort((a, b) => a.doneAt! - b.doneAt!)[0]; if (due) return { j: due, kind: "owed", days: ago(due.sentAt ?? due.doneAt!) };
  const q = jobs.filter((j) => stage(j) === "quote" && j.quote!.sentAt && ok(j) && ago(j.quote!.sentAt) >= 3).sort((a, b) => a.quote!.sentAt! - b.quote!.sentAt!)[0]; return q ? { j: q, kind: "quote", days: ago(q.quote!.sentAt!) } : null;
}
