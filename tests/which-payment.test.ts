/* Which payment paid which bill (Jan 1, 2027: the money audit): 600 made-up homes, half of them untidy, where the test knows who paid
   what. Each has ten bills and everything around them that could be taken for one: a $25 gift to the same church, co-pays in the dental
   plan's bucket, trips to the store with the yearly fee, cash, $65 to a friend. The version before got 1 bill in 17 wrong in the tidy homes. */
import { expect, it } from "vitest";
import { billBook, billsDue, type Bill, type SortedTxn } from "../src/lib/money-core.js";

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), r2 = (n: number) => Math.round(n * 100) / 100;

function home(seed: number, messy: boolean) {
  const r = rng(seed), pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)], txns: SortedTxn[] = [], truth = new Set<string>(), today = "2027-02-16"; let k = 0;
  const B = (id: string, amount: number, dueDay: number, categoryId: string, o = {}) => ({ id, type: "expense", name: id, amount, dueDay, cadence: "monthly", categoryId, anchorDate: "", ...o }) as Bill;
  const bills = [B("rent", 1400, 1, "rent"), B("net", 65, 28, "net"), B("power", 140, 12, "power"), B("phone", 98, 4, "phone"), B("dental", 60, 10, "med"), B("life", 35.25, 18, "ins"), B("auto", 110.4, 12, "ins"), B("chase", 85, 11, "chase"),
    B("club", 65, 20, "groceries", { cadence: "yearly", dueMonth: pick([1, 2]) }), B("tithe", 200, 0, "give", { cadence: "biweekly", anchorDate: "2026-02-01" })];
  const put = (day: string, amount: number, at: string, cat: string | null, o = {}) => { if (day <= today) txns.push({ id: "x" + k++, date: day, month: day.slice(0, 7), amount: r2(-amount), merchant: at, name: at.toUpperCase(), hint: "", cat, ...o } as never); };
  const off = () => { const x = r(); return messy ? (x < 0.15 ? 5 + Math.floor(r() * 12) : x < 0.5 ? -Math.floor(r() * 6) : Math.floor(r() * 4)) : x < 0.3 ? -Math.floor(r() * 4) : Math.floor(r() * 3); };
  for (const o of billsDue(bills, "2026-08-01", "2027-03-05")) {
    if (r() < (messy ? 0.08 : 0.03)) continue; // this one he forgot
    const day = add(o.date, off());
    ({ rent: () => put(day, 1400, messy && r() < 0.15 ? "Check" : "Zelle Uncle Bob", r() < 0.85 ? "rent" : null), net: () => put(day, 65, "Ziply Fiber", r() < 0.9 ? "net" : null), power: () => put(day, 70 + r() * 140, "Avista", "power"),
      phone: () => put(day, o.date < "2026-12" ? 92 : 98, "T-Mobile", "phone"), dental: () => put(day, 60, "Delta Dental", "med"), chase: () => put(day, r() < 0.5 ? 85 : 85 + Math.round(r() * 300), "Chase Credit Crd Epay", "chase"), club: () => put(day, 65, "Costco Whse", "groceries"),
      tithe: () => put(day, messy && r() < 0.1 ? 220 : 200, "Heart Giving", "give"), auto: () => put(day, 110.4, "State Farm", "ins"), life: () => put(day, 35.25, "State Farm", "ins") } as Record<string, () => void>)[o.id]();
    if (day <= today) truth.add(o.id + "|" + o.date);
  }
  for (let d = "2026-08-01"; d <= today; d = add(d, 1)) { // everything else that leaves the account
    if (r() < 0.15) put(d, 20 + r() * 220, pick(["Costco Whse", "WinCo", "WinCo"]), "groceries"); if (r() < 0.02) put(d, pick([6.49, 25, 45, 120]), "Kootenai Clinic", "med"); if (r() < 0.012) put(d, 20 + r() * 60, "Best Buy", "phone");
    if (r() < 0.02) put(d, 25, "Heart Giving", "give"); if (r() < 0.03) put(d, pick([20, 40, 100, 200]), "ATM Withdrawal", null, { hint: "TRANSFER_OUT_WITHDRAWAL" });
    if (messy && r() < 0.02) put(d, pick([65, 60, 85, 200]), pick(["Venmo", "Zelle Jim"]), null); if (messy && r() < 0.01) put(d, 50 + Math.round(r() * 200), "Chase Credit Crd Epay", "chase");
  }
  return { bills, txns, truth };
}
function count(messy: boolean) {
  const out = { bills: 0, missed: [] as string[], alarms: [] as string[] }; // missed: called paid, and isn't. alarms: the other way round
  for (let s = 1; s <= 300; s++) { const h = home(s * 7919 + (messy ? 5 : 0), messy), book = billBook(h.bills, h.txns, []);
    for (const o of billsDue(h.bills, "2026-12-01", "2027-02-25")) { const key = o.id + "|" + o.date, is = h.truth.has(key), says = !!book.of(o.r, o.date); out.bills++; if (is !== says) (says ? out.missed : out.alarms).push(`${s} ${key}`); } }
  return out;
}
it("300 tidy homes: every bill right", () => { const c = count(false); expect(c.bills).toBe(9000); expect(c.missed).toEqual([]); expect(c.alarms).toEqual([]); });
it("300 untidy ones (two weeks late, twice on one card, $20 over): 99 in 100, and the rest could be read either way", () => { const c = count(true); expect(c.missed.length).toBeLessThan(90); expect(c.alarms.length).toBeLessThan(90); });
