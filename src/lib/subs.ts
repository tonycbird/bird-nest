/* Subscriptions (Dec 31): the same amount, from the same place, every month or every year. Found from the bank's own list, so
   nothing has to be typed in. One that quietly goes up is said once, with what it was. Pure, for tests. */
import { SKIP, storeKeyFor, tidyPayee } from "./money-core.js";

export interface SubTxn { date: string; amount: number; merchant: string; name: string; cat: string | null; pending?: boolean; txn?: string }
export interface Sub { key: string; name: string; amount: number; every: "month" | "year"; last: string; count: number; was: number | null; upOn: string | null }
const dayNo = (iso: string) => Math.round(Date.parse(iso + "T12:00:00Z") / 864e5), r2 = (n: number) => Math.round(n * 100) / 100;
const MONTHLY = (g: number) => g >= 25 && g <= 36, YEARLY = (g: number) => g >= 350 && g <= 381;
interface Chain { amounts: number[]; dates: string[]; every: "month" | "year" | null; name: string }

/** `not`: buckets that are bills already (they're in Bills), or income. */
export function subsOf(sorted: SubTxn[], not: Set<string>, today: string): Sub[] {
  const by = new Map<string, SubTxn[]>();
  for (const t of sorted) {
    if (!(t.amount < 0) || t.pending || t.txn || t.cat === SKIP || (t.cat && not.has(t.cat)) || t.date > today) continue; // a split one isn't a subscription
    const k = storeKeyFor(t); if (k) by.set(k, [...(by.get(k) ?? []), t]);
  }
  const out: Sub[] = [];
  for (const [key, list] of by) {
    const chains: Chain[] = [];
    const days = [...new Set(list.map((t) => t.date))].sort();
    for (const day of days) {
      let left = list.filter((t) => t.date === day).map((t) => ({ a: r2(-t.amount), t }));
      const fits = (c: Chain) => { const g = dayNo(day) - dayNo(c.dates[c.dates.length - 1]), e = MONTHLY(g) ? "month" as const : YEARLY(g) ? "year" as const : null; return e && (!c.every || c.every === e) ? e : null; };
      // The same amount goes on; what's left over may be one whose price changed.
      for (const same of [true, false]) left = left.filter(({ a }) => {
        const c = chains.find((x) => { const p = x.amounts[x.amounts.length - 1]; return !!fits(x) && (same ? Math.abs(p - a) < 0.011 : x.amounts.length >= 2 && a / p > 0.6 && a / p < 1.7); });
        if (!c) return true;
        c.every = fits(c); c.amounts.push(a); c.dates.push(day); return false;
      });
      for (const { a, t } of left) chains.push({ amounts: [a], dates: [day], every: null, name: (t.merchant || tidyPayee(t.name) || t.name || key).trim() });
    }
    for (const c of chains) {
      const n = c.amounts.length, last = c.dates[n - 1], age = dayNo(today) - dayNo(last), steps = c.amounts.slice(1).filter((a, i) => Math.abs(a - c.amounts[i]) > 0.011).length;
      if (!c.every || n < (c.every === "year" ? 2 : 3) || age > (c.every === "year" ? 385 : 40) || steps > Math.floor(n / 3)) continue; // a power bill moves every month: that's a bill, not a subscription
      let at = -1; for (let i = 1; i < n; i++) if (c.amounts[i] > c.amounts[i - 1] + 0.011) at = i;
      const up = at > 0 && c.amounts.slice(at).every((a) => Math.abs(a - c.amounts[n - 1]) < 0.011);
      out.push({ key: `${key}|${c.amounts[n - 1]}`, name: c.name.slice(0, 40), amount: c.amounts[n - 1], every: c.every, last, count: n, was: up ? c.amounts[at - 1] : null, upOn: up ? c.dates[at] : null });
    }
  }
  return out.sort((a, b) => perMonth(b) - perMonth(a) || (a.name < b.name ? -1 : 1));
}
export const perMonth = (s: Pick<Sub, "amount" | "every">) => (s.every === "year" ? s.amount / 12 : s.amount);
export const subsTotal = (subs: Sub[]) => r2(subs.reduce((a, s) => a + perMonth(s), 0));
/** The ones that went up lately. */
export const wentUp = (subs: Sub[], since: string) => subs.filter((s) => s.upOn && s.upOn >= since);
