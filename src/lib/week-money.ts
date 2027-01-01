/* The two of them and their money, once a week (Dec 31): a page in Sunday's Plan your week, and a text to Abby. What last week
   took, what this week needs, what to keep an eye on. Everyday spending only: rent isn't news. Pure, for tests. */
import type { DueBill } from "./budget";
import { everydayRows } from "./budget-rows";
import { SKIP, type Bill, type BudgetMonth, type Paycheck } from "./money-core.js";
import { $ } from "./afford";
import { dayWord } from "./money-words";
import type { Sub } from "./subs";

export interface WeekMoney {
  from: string; to: string; partial: boolean;                    // last week (partial: since the fresh start, not the whole week)
  spent: number; less: number;                                   // less than the week before by (0 when it wasn't: only a good comparison is said)
  top: { key: string | null; name: string; amount: number }[];
  bills: { name: string; amount: number; date: string }[]; pay: { date: string; amount: number } | null;
  watch: { key: string; name: string; left: number; avail: number; over: boolean }[];
  up: Sub[]; left: number; live: number | null; until: string | null; toSort: number;
}
interface In {
  today: string; start: string; begin: string | null;            // begin: the month he started fresh
  sorted: { date: string; amount: number; cat: string | null }[]; names: Map<string, string>; income: Set<string>; debt: Set<string>; bills: Bill[];
  bm: BudgetMonth; pp: Paycheck | null; due: DueBill[]; up: Sub[];
}
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), r2 = (n: number) => Math.round(n * 100) / 100;

export function weekMoney(i: In): WeekMoney {
  const whole = add(i.start, -7), first = i.begin ? i.begin + "-01" : whole, from = whole < first ? first : whole, to = [add(i.start, -1), i.today].sort()[0];
  const forBill = new Set(i.bills.filter((b) => b.type === "expense" && b.categoryId).map((b) => b.categoryId));
  const everyday = (a: string, b: string) => i.sorted.filter((t) => t.date >= a && t.date <= b && t.cat !== SKIP && !(t.cat && (i.income.has(t.cat) || i.debt.has(t.cat) || forBill.has(t.cat))) && (t.cat || t.amount < 0));
  const sum = (ts: { amount: number }[]) => r2(-ts.reduce((a, t) => a + t.amount, 0)), mine = everyday(from, to), before = add(whole, -7), prior = before >= first ? sum(everyday(before, add(whole, -1))) : 0;
  const by = new Map<string | null, number>(); for (const t of mine) by.set(t.cat, (by.get(t.cat) ?? 0) - t.amount);
  const top = [...by].filter(([, a]) => a >= 0.5).sort((a, b) => b[1] - a[1]).map(([key, amount]) => ({ key, name: key ? i.names.get(key) ?? "Something" : "Not sorted yet", amount: r2(amount) }));
  const spent = Math.max(0, sum(mine)), end = add(i.start, 6), days = new Date(Date.UTC(+i.today.slice(0, 4), +i.today.slice(5, 7), 0)).getUTCDate(), gone = +i.today.slice(8) / days;
  const live = i.bm.month === i.today.slice(0, 7), rows = everydayRows(i.bm, i.bills);
  const watch = !live ? [] : rows.filter((r) => r.left < -0.5 || (r.avail >= 30 && gone < 0.8 && r.left < r.avail * 0.25 && r.spent / r.avail > gone + 0.2)).sort((a, b) => a.left / Math.max(1, a.avail) - b.left / Math.max(1, b.avail)).slice(0, 3)
    .map((r) => ({ key: r.key, name: r.name, left: r2(r.left), avail: r2(r.avail), over: r.left < -0.5 }));
  const pay = i.pp && i.pp.next.start >= i.start && i.pp.next.start <= end ? { date: i.pp.next.start, amount: i.pp.next.in } : null;
  return { from, to, partial: from !== whole, spent, less: prior > 0 && spent < prior - 5 && from === whole ? Math.round(prior - spent) : 0, top, watch, pay, up: i.up,
    bills: i.due.filter((b) => !b.paid && b.date >= i.today && b.date <= end).map(({ name, amount, date }) => ({ name, amount, date })), left: r2(rows.reduce((a, r) => a + r.left, 0)), live: i.pp ? i.pp.live : null, until: i.pp ? i.pp.next.start : null, toSort: i.bm.toSort };
}
/** Is there anything to say? */
export const worthMoney = (w: WeekMoney) => w.spent > 0 || w.bills.length > 0 || !!w.pay || w.watch.length > 0;

const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** The text to Abby: four short lines at most, no lecture. */
export function moneyText(w: WeekMoney, today: string, month: string): string {
  const day = (d: string) => dayWord(d, today), lines = ["Our money this week:"];
  if (w.spent > 0) lines.push(`We spent ${$(w.spent)}${w.partial ? " so far" : ""}${w.top.length > 1 ? `: ${w.top.slice(0, 3).map((t) => `${t.name} ${$(t.amount)}`).join(", ")}` : ""}.${w.less ? ` That's ${$(w.less)} less than the week before.` : ""}`);
  lines.push(w.left < -0.5 ? `${month}'s buckets are ${$(-w.left)} over.` : `${$(w.left)} left in ${month}'s buckets.`);
  const ahead = [...w.bills.map((b) => `${b.name} ${$(b.amount)} ${day(b.date)}`), ...(w.pay ? [`payday ${day(w.pay.date)}`] : [])]; if (ahead.length) lines.push(`Coming up: ${and(ahead.slice(0, 5))}.`);
  const over = w.watch.filter((x) => x.over); if (over.length) lines.push(`${and(over.map((x) => `${x.name} is ${$(-x.left)} over`))}.`);
  return lines.join("\n");
}
