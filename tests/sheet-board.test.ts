import { describe, expect, test } from "vitest";
import type { BudgetRow } from "../src/lib/db";
import { fromRows, sortAll } from "../src/lib/budget-rows";
import { budgetMonth, keepOf, lateSince, monthBills, paidCheck, payPeriod, planOf } from "../src/lib/money-core.js";
import { kitFrom, kitOf, numbersOf, type SheetTxn } from "../src/lib/sheet-board";
import { boardOf } from "../src/lib/sheet-layout";

/* Abby's sheet (Dec 31): the helper has only a small kit from the phone and the bank's copy. Whatever day it is, the numbers it
   works out must be the ones Perch shows. */

const NOW = (day: string) => Date.parse(day + "T14:00:00Z");
const accounts = (bal: number, at: number) => [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "1", type: "depository", subtype: "checking", current: bal, available: bal, updated: at }, { account_id: "card", item_id: "i", name: "Visa", mask: "2", type: "credit", subtype: "credit card", current: 900, available: null, updated: at }];
export const row = (r: Partial<BudgetRow> & Pick<BudgetRow, "id" | "kind">): BudgetRow => ({ updated_at: "2027-01-01T00:00:00Z", ...r });
export const tx = (id: string, amount: number, date: string, merchant: string, o: Partial<SheetTxn> = {}): SheetTxn => ({ id, account_id: "joint", date, month: date.slice(0, 7), amount, name: "", merchant, pending: false, hint: "", ...o });
const STORES = ["WinCo", "Pizza Place", "Maverik", "Les Schwab", "Walmart", "Corner Shop", "Lakewood Vet", "Venmo"];
export const budget = (start: string | null, plans: string[]): BudgetRow[] => [
  ...([["groceries", "Groceries", "food", 0, 0], ["dining", "Dining Out", "food", 1, 0], ["fuel", "Fuel", "transport", 0, 0], ["car", "Car Repairs", "transport", 1, 1], ["gifts", "Gifts", "fun", 0, 1], ["rent", "Rent", "housing", 0, 0], ["net", "Internet", "housing", 1, 0], ["ins", "Car Insurance", "insurance", 0, 1], ["visa", "Visa", "debtsave", 0, 0], ["income", "Income", "income", 0, 0], ["old", "Old one", "fun", 1, 0]] as const)
    .map(([key, name, group, order, keep]) => row({ id: "env:" + key, kind: "envelope", key, name, group, order, archived: key === "old", rollover: !!keep, priority: key === "visa" ? "payoff" : "" })),
  ...plans.map((m, i) => row({ id: "plan:" + m, kind: "plan", month: m, amounts: { groceries: 600, dining: 120 + i * 10, fuel: 160, car: 80, gifts: 40, rent: 1400, net: 65, ins: 50, visa: 90 }, carry: {} })),
  row({ id: "bill:rent", kind: "bill", type: "expense", name: "Rent", amount: 1400, dueDay: 1, cadence: "monthly", categoryId: "rent" }), row({ id: "bill:net", kind: "bill", type: "expense", name: "Internet", amount: 65, dueDay: 28, cadence: "monthly", categoryId: "net" }),
  row({ id: "bill:ins", kind: "bill", type: "expense", name: "Car insurance", amount: 300, dueDay: 10, cadence: "semiannual", dueMonth: 3, categoryId: "ins" }), row({ id: "bill:visa", kind: "bill", type: "expense", name: "Visa extra", amount: 90, dueDay: 12, cadence: "monthly", categoryId: "visa" }),
  row({ id: "bill:pay", kind: "bill", type: "income", name: "Pay", amount: 1600, dueDay: 0, cadence: "biweekly", anchorDate: "2027-01-08", categoryId: "" }), row({ id: "bill:pay2", kind: "bill", type: "income", name: "Pay 2", amount: 700, dueDay: 0, cadence: "biweekly", anchorDate: "2027-01-08", categoryId: "" }),
  row({ id: "label:winco", kind: "label", key: "winco", categoryId: "groceries" }), row({ id: "label:pizza place", kind: "label", key: "pizza place", categoryId: "dining" }), row({ id: "label:maverik", kind: "label", key: "maverik", categoryId: "fuel" }), row({ id: "label:les schwab", kind: "label", key: "les schwab", categoryId: "car" }),
  row({ id: "prefs", kind: "prefs", ...(start ? { start } : {}), groups: [{ id: "income", name: "Income", isIncome: true }], mixed: { walmart: { groceries: 3, gifts: 2 } } }),
];
/** The numbers the phone shows, from everything it has. */
function phone(rows: BudgetRow[], txns: SheetTxn[], bank: { accounts: never[]; items: never[] }, day: string) {
  const d = fromRows(rows, bank, NOW(day)), { ctx, sorted } = sortAll(d, txns), dd = { ...d, income: ctx.income }, st = paidCheck(d.bills, sorted, d.marks), m = d.start! > day.slice(0, 7) ? d.start! : day.slice(0, 7);
  const bm = budgetMonth(dd, m, day, sorted, planOf(m, dd, day, sorted), st);
  return { bm, bills: monthBills(d.bills, m, st), pp: payPeriod({ bills: d.bills, income: ctx.income, optional: new Set(["visa"]), bank: d.bank, marks: d.marks, keep: m === day.slice(0, 7) ? keepOf(bm, d.envelopes) : [], since: lateSince(d.start, day, sorted) }, day, sorted, st) };
}
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const dayAdd = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

describe("the helper's numbers are Perch's numbers", () => {
  test("150 made-up households, on the day the kit was packed and up to three weeks after, with no phone open", () => {
    let days = 0;
    for (let s = 1; s <= 150; s++) {
      const r = rng(s * 7919), rows = budget("2027-01", ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]), txns: SheetTxn[] = [];
      for (let i = 0; i < 160; i++) { const day = dayAdd("2026-12-01", Math.floor(r() * 150)), store = STORES[Math.floor(r() * STORES.length)]; txns.push(tx("t" + i, -r2(3 + r() * 120), day, store, r() < 0.1 ? { amount: r2(5 + r() * 40) } : {})); }
      for (let d = "2026-12-25"; d < "2027-05-01"; d = dayAdd(d, 14)) txns.push(tx("p" + d, 1600, d, "", { name: "PAYROLL", hint: "INCOME_WAGES" }), tx("q" + d, 700, d, "", { name: "PAYROLL TWO", hint: "INCOME_WAGES" }));
      for (const m of ["2027-01", "2027-02", "2027-03", "2027-04"]) if (r() < 0.8) txns.push(tx("r" + m, -1400, m + "-02", "Landlord", { hint: "RENT_AND_UTILITIES_RENT" }));
      // what he has done himself so far
      for (const t of txns) { const x = r(); if (x < 0.15) rows.push(row({ id: "sort:" + t.id, kind: "sort", txn: t.id, categoryId: ["groceries", "gifts", "car", "_skip", "old", "rent"][Math.floor(r() * 6)] })); else if (x < 0.22 && t.amount < 0) rows.push(row({ id: "sort:" + t.id, kind: "sort", txn: t.id, categoryId: "groceries", parts: [{ cat: "groceries", amount: r2(1 + r() * 20) }, { cat: "gifts", amount: 5 }] })); }
      if (r() < 0.5) rows.push(row({ id: "mark:bill_x", kind: "mark", billId: "net", month: "2027-02", amount: 65, date: "2027-02-27" }));
      const packed = dayAdd("2027-01-02", Math.floor(r() * 85)), seen = txns.filter((t) => t.date <= packed), later = dayAdd(packed, Math.floor(r() * 22));
      const bank = (day: string) => ({ accounts: accounts(r2(500 + s * 3), NOW(day) - 3600e3) as never[], items: [{ item_id: "i", last_sync: NOW(day) - 3600e3 }] as never[] });
      // He sorts only what the phone has seen: anything later follows the rules, on both sides.
      const mine = rows.filter((x) => x.kind !== "sort" || seen.some((t) => t.id === x.txn));
      const kit = JSON.parse(JSON.stringify(kitOf(mine, fromRows(mine, bank(packed)), seen, packed)));
      for (const day of [packed, later]) {
        const have = txns.filter((t) => t.date <= day), n = numbersOf(kit, have.filter((t) => t.date >= kitFrom(kit)), bank(day), day, NOW(day))!, p = phone(mine, have, bank(day) as never, day); days++;
        const line = (b: typeof p.bm) => b.rows.map((x) => `${x.name} ${x.planned}/${x.avail}/${x.spent}/${x.left} ${x.bills.map((y) => y.date + y.paid).join()}`);
        expect(line(n.bm), `household ${s}, packed ${packed}, asked ${day}`).toEqual(line(p.bm));
        expect([n.bm.planned, n.bm.toBudget, n.bm.toSort, n.pp?.live, n.pp?.aside, n.pp?.toCome, n.pp?.next.start]).toEqual([p.bm.planned, p.bm.toBudget, p.bm.toSort, p.pp?.live, p.pp?.aside, p.pp?.toCome, p.pp?.next.start]);
        expect(n.bills).toEqual(p.bills);
      }
    }
    expect(days).toBe(300);
  });
  /* The money audit (Jan 1, 2027): which payment paid which bill goes by what that bill's payments usually look like. The phone has
     years of them, the helper only what the kit reads back to: they must still agree on every bill. */
  test("150 more, with fifteen months of bills of every kind: late, early, sent back, never the same twice, from a store they shop at", () => {
    let paid = 0, open = 0;
    for (let s = 1; s <= 150; s++) {
      const r = rng(s * 104729), pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)], txns: SheetTxn[] = []; let k = 0;
      const e = (key: string, name: string, group: string) => row({ id: "env:" + key, kind: "envelope", key, name, group, order: 5, archived: false }), b = (id: string, amount: number, dueDay: number, categoryId: string, o: Partial<BudgetRow> = {}) => row({ id: "bill:" + id, kind: "bill", type: "expense", name: id, amount, dueDay, cadence: "monthly", categoryId, ...o });
      const rows = [...budget("2027-01", ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]), e("power", "Power", "housing"), e("phone", "Phone", "personal"), e("med", "Medical", "insurance"), e("give", "Giving", "giving"),
        b("power", 140, 12, "power"), b("phone", 98, 4, "phone"), b("dental", 60, 10, "med"), b("life", 35.25, 18, "ins"), b("auto", 110.4, 12, "ins"), b("club", 65, 20, "groceries", { cadence: "yearly", dueMonth: pick([1, 2, 3]) }), b("tithe", 200, 0, "give", { cadence: "biweekly", anchorDate: "2026-02-01" })];
      const put = (day: string, amount: number, at: string, cat: string | null, o: Partial<SheetTxn> = {}) => { const t = tx(`x${s}-${k++}`, r2(-amount), day, at, o); txns.push(t); if (cat) rows.push(row({ id: "sort:" + t.id, kind: "sort", txn: t.id, categoryId: cat })); if (r() < 0.04) { const u = tx(`x${s}-${k++}`, r2(amount), dayAdd(day, 1 + Math.floor(r() * 5)), at); txns.push(u); if (cat && r() < 0.7) rows.push(row({ id: "sort:" + u.id, kind: "sort", txn: u.id, categoryId: cat })); } };
      const off = () => Math.floor(r() * 12) - 4, late = r() < 0.3 ? 14 : 0;
      for (let m = 0; m < 15; m++) {
        const mo = new Date(Date.UTC(2026, 1 + m, 1)).toISOString().slice(0, 7), on = (d: number) => dayAdd(`${mo}-${String(d).padStart(2, "0")}`, off() + late);
        if (r() < 0.93) put(on(1), 1400, pick(["Zelle Uncle Bob", "Zelle Uncle Bob", "Check"]), r() < 0.8 ? "rent" : null);
        if (r() < 0.9) put(on(12), 48 + r() * 180, "Avista", "power"); if (r() < 0.9) put(on(4), m < 11 ? 92 : pick([92, 98]), "T-Mobile", "phone"); if (r() < 0.15) put(on(9), 35 + r() * 60, "Best Buy", "phone");
        if (r() < 0.9) put(on(10), 60, "Delta Dental", "med"); if (r() < 0.5) put(on(8), pick([6.49, 25, 45, 60]), "Kootenai Clinic", "med");
        if (r() < 0.6) { put(on(12), 110.4, "State Farm", "ins"); put(on(18), 35.25, "State Farm", "ins"); } else if (r() < 0.8) put(on(13), 145.65, "State Farm", "ins");
        if (r() < 0.9) put(on(28), 65, "Ziply Fiber", r() < 0.8 ? "net" : null); if (r() < 0.2) put(on(26), 65, "Venmo", null);
        for (let w = 0; w < 4; w++) { put(dayAdd(`${mo}-02`, w * 7), pick([65, 61.2, 182.4, 240.13, 95]), pick(["Costco Whse", "WinCo"]), "groceries"); if (r() < 0.1) put(dayAdd(`${mo}-05`, w * 6), 25, "Heart Giving", "give"); }
      }
      for (let d = "2026-02-01"; d < "2027-05-01"; d = dayAdd(d, 14)) if (r() < 0.9) put(dayAdd(d, Math.floor(off() / 2)), pick([200, 200, 200, 190, 400]), "Heart Giving", "give");
      for (let d = "2026-02-06"; d < "2027-05-01"; d = dayAdd(d, 14)) txns.push(tx("p" + d, 1600, d, "", { name: "PAYROLL", hint: "INCOME_WAGES" }));
      const packed = dayAdd("2027-01-02", Math.floor(r() * 85)), seen = txns.filter((t) => t.date <= packed), later = dayAdd(packed, Math.floor(r() * 22));
      const bank = (day: string) => ({ accounts: accounts(r2(500 + s * 3), NOW(day) - 3600e3) as never[], items: [{ item_id: "i", last_sync: NOW(day) - 3600e3 }] as never[] }), mine = rows.filter((x) => x.kind !== "sort" || seen.some((t) => t.id === x.txn));
      const kit = JSON.parse(JSON.stringify(kitOf(mine, fromRows(mine, bank(packed)), seen, packed)));
      for (const day of [packed, later]) {
        const have = txns.filter((t) => t.date <= day), n = numbersOf(kit, have.filter((t) => t.date >= kitFrom(kit)), bank(day), day, NOW(day))!, p = phone(mine, have, bank(day) as never, day), due = (x: typeof p.bills) => x.filter((y) => y.kind === "bill").map((y) => `${y.date} ${y.name} ${y.paid}`);
        expect(due(n.bills), `household ${s}, packed ${packed}, asked ${day}`).toEqual(due(p.bills)); expect([n.pp?.live, n.pp?.toCome, n.pp?.waiting, n.pp?.spent], `household ${s}, ${day}`).toEqual([p.pp?.live, p.pp?.toCome, p.pp?.waiting, p.pp?.spent]);
        for (const x of p.bills) if (x.kind === "bill" && x.date <= day) { if (x.paid) paid++; else open++; }
      }
    }
    expect(paid).toBeGreaterThan(700); expect(open).toBeGreaterThan(100);
  });
  const r2 = (n: number) => Math.round(n * 100) / 100;
  test("nothing until he starts a month; before it begins, its plan", () => {
    const bank = { accounts: accounts(900, NOW("2026-12-31")) as never[], items: [] as never[] };
    const none = kitOf(budget(null, []), fromRows(budget(null, []), bank), [], "2026-12-31"); expect(none.start).toBeNull(); expect(numbersOf(none, [], bank, "2026-12-31", NOW("2026-12-31"))).toBeNull(); expect(kitFrom(none)).toBe("9999-12-31");
    const rows = budget("2027-01", ["2027-01"]), kit = kitOf(rows, fromRows(rows, bank), [], "2026-12-31"), n = numbersOf(kit, [], bank, "2026-12-31", NOW("2026-12-31"))!;
    expect([n.month, n.begun, n.toSpend, n.burn.length, n.months.length]).toEqual(["2027-01", false, 600 + 120 + 160 + 80 + 40, 0, 0]);
  });
  test("the first of the month, no phone open yet: the next plan was packed ahead", () => {
    const rows = budget("2027-01", ["2027-01"]), bank = { accounts: accounts(900, NOW("2027-01-31")) as never[], items: [] as never[] }, tt = [tx("a", -30, "2027-01-15", "Les Schwab")];
    const kit = kitOf(rows, fromRows(rows, bank), tt, "2027-01-31"); expect(kit.plans.map((p) => p.month)).toEqual(["2027-01", "2027-02"]);
    const n = numbersOf(kit, tt, bank, "2027-02-01", NOW("2027-02-01"))!; expect(n.month).toBe("2027-02"); expect(n.bm.rows.find((x) => x.key === "car")).toMatchObject({ avail: kit.plans[1].amounts.car ?? 0 + 50 }); expect(n.months.map((m) => m.month)).toEqual(["2027-02"]);
  });
  test("day by day: what's left, and an even pace; the money adds up on the last day", () => {
    const rows = budget("2027-01", ["2027-01"]), bank = { accounts: accounts(900, NOW("2027-01-10")) as never[], items: [] as never[] }, tt = [tx("a", -100, "2027-01-03", "WinCo"), tx("b", -50, "2027-01-08", "Pizza Place"), tx("c", -1400, "2027-01-02", "Landlord", { hint: "RENT_AND_UTILITIES_RENT" }), tx("d", 20, "2027-01-09", "WinCo")];
    const n = numbersOf(kitOf(rows, fromRows(rows, bank), tt, "2027-01-10"), tt, bank, "2027-01-10", NOW("2027-01-10"))!, all = 600 + 120 + 160 + 80 + 40;
    expect(n.burn).toHaveLength(31); expect([n.burn[1].left, n.burn[2].left, n.burn[7].left, n.burn[9].left, n.burn[10].left]).toEqual([all, all - 100, all - 150, all - 130, null]); expect(n.burn[30].pace).toBe(0); expect(n.burn[9].left).toBe(n.toSpend);
  });
  test("thirty cents over is $0 on the sheet, never “$0 over” (the money audit, bug 30)", () => {
    const rows = budget("2027-01", ["2027-01"]), day = "2027-01-20", bank = { accounts: accounts(900, NOW(day)) as never[], items: [{ item_id: "i", last_sync: NOW(day) }] as never[] }, tt = [tx("a", -600.3, "2027-01-05", "WinCo"), tx("b", -130, "2027-01-06", "Pizza Place")];
    const n = numbersOf(kitOf(rows, fromRows(rows, bank), tt, day), tt, bank, day, NOW(day)), cell = (w: string) => boardOf(n, [], { now: NOW(day) }).tabs[0].rows.find((r) => r.label === w)!.cells[1]; expect([cell("Groceries"), cell("Dining Out")]).toEqual([0, -10]);
  });
  test("small: a busy half year packs into a few dozen kilobytes", () => {
    const rows = budget("2027-01", ["2027-01", "2027-02", "2027-03"]), tt = Array.from({ length: 900 }, (_, i) => tx("Kx9d8fj3kd9f8j3kd9f8j3k4j5h6g" + i, -20, dayAdd("2026-09-01", i % 200), STORES[i % 4]));
    for (let i = 0; i < 160; i++) rows.push(row({ id: "label:store " + i, kind: "label", key: "store number " + i, categoryId: "groceries" }));
    const k = kitOf(rows, fromRows(rows, { accounts: accounts(1, 1) as never[], items: [] }), tt, "2027-03-15"); expect(JSON.stringify(k).length).toBeLessThan(60_000);
  });
});
