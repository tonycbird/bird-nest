/* The low-balance warning (Dec 29, his pick #2). His bank history: 13 overdraft fees from April to August 2026, $324.22.
   Perch walks the bank's own balance forward a day at a time: the bills on their days, the next paycheck, and what an
   ordinary day costs. The first day it would run out is the one it names, days ahead. When nothing's wrong it says nothing.
   Pure, for tests. */
import type { Paycheck } from "./money-core.js";
import { addDays } from "./time";
import { $ } from "./afford";
import { dayWord } from "./money-words";

export interface LowDay { date: string; balance: number; out: { name: string; amount: number }[]; in: number }
export interface Low {
  date: string; short: number;                             // the first day it runs out, and by how much that day
  why: { name: string; amount: number } | null;            // the bill that does it (null: ordinary spending does)
  before: number;                                          // what's there before that bill
  need: number;                                            // the most it runs short before money comes in again
  sure: boolean;                                           // the bills alone do it, however little he spends
  aDay: number | null;                                     // spend this much a day until money comes in and it clears (null: it won't)
}
export interface Look { days: LowDay[]; low: Low | null; pace: number; payday: string; least: { date: string; balance: number } | null }
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What an ordinary day costs: the middle one of his last six weeks, so one big Costco run doesn't set it. */
export function everyday(txns: { date: string; amount: number }[], today: string): number {
  const weeks = Array.from({ length: 6 }, (_, i) => { const to = addDays(today, -1 - i * 7), from = addDays(to, -6); return -txns.filter((t) => t.date >= from && t.date <= to).reduce((a, t) => a + t.amount, 0); });
  const oldest = txns.reduce((m, t) => (t.date < m ? t.date : m), today);
  if (oldest > addDays(today, -21)) return 0; // not enough to go on: the bills alone
  const known = weeks.filter((_, i) => addDays(today, -7 - i * 7) >= oldest).map((w) => Math.max(0, w)).sort((a, b) => a - b), n = known.length;
  return n ? r2((n % 2 ? known[(n - 1) / 2] : (known[n / 2 - 1] + known[n / 2]) / 2) / 7) : 0;
}

export const AHEAD = 14;
/** The next two weeks, a day at a time. Null without a fresh balance: guessing would cry wolf. */
export function lookAhead(p: Pick<Paycheck, "bank" | "coming" | "waiting" | "next">, today: string, pace = 0, span = AHEAD): Look | null {
  if (p.bank == null) return null;
  const last = [addDays(today, span), p.next.end].sort()[0], bills = [...p.waiting, ...p.next.bills.filter((b) => !b.optional && !b.paid).map((b) => ({ name: b.name, date: b.date, amount: b.amount }))];
  let bal = p.bank + p.coming, flat = bal, spentDays = 0, low: Low | null = null, first: Low | null = null;
  const days: LowDay[] = [], flats: number[] = [];
  for (let d = today; d <= last; d = addDays(d, 1)) {
    const inn = d === p.next.start ? p.next.in : 0, out = bills.filter((b) => b.date === d);
    bal += inn; flat += inn;
    if (d > today) { bal -= pace; spentDays++; }
    const before = bal, sum = out.reduce((a, b) => a + b.amount, 0);
    bal -= sum; flat -= sum;
    if (inn) first = null; // money came in: a new stretch
    if (!first && bal < -0.5) {
      const top = [...out].sort((a, b) => b.amount - a.amount)[0] ?? null;
      first = { date: d, short: r2(-bal), why: before >= -0.5 && top ? { name: top.name, amount: top.amount } : null, before: r2(before), need: 0, sure: false, aDay: null };
    }
    // How sure: the bills are certain; a guess at ordinary spending gets shakier the further out it is. A few dollars short ten
    // days from now isn't news yet. It is when it's closer, or bigger, or when the bills alone do it. Then it names the first day.
    if (!low && first && bal < -0.5 && (flat < -0.5 || -bal >= pace * spentDays * 0.25)) low = first;
    flats.push(flat);
    days.push({ date: d, balance: r2(bal), out: out.map(({ name, amount }) => ({ name, amount })), in: r2(inn) });
  }
  if (low) { // until the next money in after it: how deep it goes, and what a day could cost instead
    const at = days.findIndex((x) => x.date === low!.date), inn = days.findIndex((x, i) => i > at && x.in > 0), end = inn < 0 ? days.length : inn;
    low.sure = flats.slice(at, end).some((x) => x < -0.5);
    low.need = r2(Math.max(...days.slice(at, end).map((x) => -x.balance)));
    const each = Math.floor(Math.min(...flats.slice(1, end).map((x, i) => x / (i + 1))));
    if (Number.isFinite(each) && each >= 1 && flats[0] >= -0.5) low.aDay = each;
  }
  const till = days.filter((x) => x.date < p.next.start), least = (till.length ? till : days).reduce<LowDay | null>((m, x) => (!m || x.balance < m.balance ? x : m), null);
  return { days, low, pace, payday: p.next.start, least: least && { date: least.date, balance: least.balance } };
}

/* ---------- words ---------- */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Friday looks $120 short" / "Today is $120 short". */
export function lowTitle(l: Low, today: string): string { const w = cap(dayWord(l.date, today)); return `${w} ${l.date === today ? "is" : "looks"} ${$(l.short)} short`; }
export function lowWhy(l: Low): string {
  return l.why ? `${l.why.name} takes ${$(l.why.amount)}, and the bank will have about ${$(Math.max(0, l.before))}.` : "At your usual pace, the bank runs out that day.";
}
/** One thing to do about it. */
export function lowFix(l: Low, today: string): string {
  if (l.aDay != null) return `Keep spending to ${$(l.aDay)} a day until payday, and it clears.`;
  const by = l.date === today ? "today" : `by ${dayWord(l.date, today)}`;
  return `You'd need ${$(l.short)} more ${by}${l.need > l.short + 1 ? `, and ${$(l.need)} in all before payday` : ""}.`;
}
/** Asked in Talk: "will we be short before payday?", "are we going to overdraft?" */
export const lowAsked = (said: string): boolean => {
  const s = said.toLowerCase().replace(/[‘’]/g, "'").replace(/[?.!]+$/, "").trim();
  return /^(?:are|am|will|do|would) (?:we|i)\b.*\b(?:short|overdraft|overdraw|overdrawn|run out(?: of money)?|make it (?:to|till|until) (?:payday|friday|the next (?:check|paycheck)))\b/.test(s) || /^(?:how low|what's the lowest|what'?s our low(?:est)? point|when (?:do|will) (?:we|i) run out)\b/.test(s) || /^(?:any|is there any) (?:money )?(?:trouble|overdrafts?) (?:coming|ahead)\b/.test(s);
};
export function lowAnswer(k: Look | null, today: string): string {
  if (!k) return "I need a fresh balance from the bank to see that.";
  if (k.low) return `${lowTitle(k.low, today)}. ${lowWhy(k.low)} ${lowFix(k.low, today)}`;
  const m = k.least;
  return `No. ${m && m.date !== today ? `The lowest is about ${$(m.balance)} on ${dayWord(m.date, today)}` : `You have about ${$(Math.max(0, m?.balance ?? 0))}`}, then payday is ${dayWord(k.payday, today)}.`;
}

/* ---------- the buzz: when it's first seen, and the morning before ---------- */
export interface LowMark { date: string; at: number }
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();
/** When to say it first: 8 the next morning, sooner if the day is nearly here. */
export function lowBuzzes(l: Low | null, today: string, now: number, was: LowMark | null): { items: { id: string; at: number; title: string; body: string; tag: string; url: string; ttl: number }[]; mark: LowMark | null } {
  if (!l || l.date <= today) return { items: [], mark: was };
  const near = was && Math.abs(Date.parse(l.date) - Date.parse(was.date)) <= 3 * 864e5; // the same trouble, a day or so moved
  const first = now < at(today, "08:00") - 60_000 ? at(today, "08:00") : l.date > addDays(today, 1) ? at(addDays(today, 1), "08:00") : now < at(today, "18:00") - 60_000 ? at(today, "18:00") : at(l.date, "07:00");
  const when = near ? was!.at : first, eve = at(addDays(l.date, -1), "17:00");
  const make = (n: number, t: number) => { const day = new Date(t); const d = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`; return { id: `bill:low:${l.date}:${n}`, at: t, title: lowTitle(l, d).slice(0, 58), body: lowWhy(l), tag: "low", url: "/?open=low", ttl: 6 * 3600 }; };
  const just = now - 50_000; // one that's due this very minute stays on the list: the helper sends it once
  const items = [...(when > just ? [make(1, when)] : []), ...(eve > just && eve - when > 12 * 3600e3 ? [make(2, eve)] : [])];
  return { items, mark: { date: l.date, at: when } };
}
