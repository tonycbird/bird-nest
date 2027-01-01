import "fake-indexeddb/auto";
import { describe, expect, test, vi } from "vitest";
import { perMonth, subsOf, subsTotal, wentUp, type SubTxn } from "../src/lib/subs";
import { moneyText, weekMoney, worthMoney } from "../src/lib/week-money";
import { budgetMonth, type Bill, type Envelope, type Paycheck } from "../src/lib/money-core.js";
import { db, type BudgetRow } from "../src/lib/db";
import { moneyWeek } from "../src/lib/budget";
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => "2027-01-17" }));

/* Dec 31: a money page on Sunday, a text to Abby, and what goes out every month without a bill for it. */
const T = (date: string, amount: number, merchant: string, cat: string | null = null, o: Partial<SubTxn> = {}): SubTxn => ({ date, amount, merchant, name: "", cat, ...o });
const monthly = (amounts: number[], merchant: string, day = 12, cat: string | null = "fun") => amounts.map((a, i) => T(new Date(Date.UTC(2026, 12 - amounts.length + i, day)).toISOString().slice(0, 10), -a, merchant, cat));

describe("every month, found in the bank's list", () => {
  const none = new Set<string>(), day = "2027-01-17";
  test("the same amount, a month apart, three times", () => {
    const s = subsOf([...monthly([15.49, 15.49, 15.49, 15.49], "Netflix"), ...monthly([11.99, 11.99], "Spotify")], none, day);
    expect(s.map((x) => [x.name, x.amount, x.count, x.last, x.was])).toEqual([["Netflix", 15.49, 4, "2026-12-12", null]]);
  });
  test("one that goes up: said once, with what it was", () => {
    const s = subsOf(monthly([15.49, 15.49, 15.49, 15.49, 17.99], "Netflix").map((t, i, a) => ({ ...t, date: i === a.length - 1 ? "2027-01-12" : a[i + 1].date.replace(/^2027-01/, "2027-01") })).filter((t, i, a) => a.findIndex((x) => x.date === t.date) === i), none, day);
    expect(s[0]).toMatchObject({ amount: 17.99, was: 15.49, upOn: "2027-01-12" }); expect(wentUp(s, "2027-01-10")).toHaveLength(1); expect(wentUp(s, "2027-01-13")).toEqual([]);
  });
  test("two at one store are two; groceries, power, a stopped one, a pending one and a bill aren't", () => {
    const ts = [...monthly([2.99, 2.99, 2.99], "Apple"), ...monthly([10.99, 10.99, 10.99], "Apple"),
      ...["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-29", "2027-01-05"].map((d) => T(d, -84, "WinCo", "food")), ...monthly([112.4, 131.2, 98.7, 140.1], "Avista", 20, "power"), ...monthly([9.99, 9.99, 9.99, 9.99], "Gym").map((t) => ({ ...t, date: t.date.replace("2026", "2025") })),
      ...monthly([65, 65, 65], "Ziply", 9, "internet"), ...monthly([20, 20, 20], "Venmo", 3, null), ...monthly([30, 30, 30], "Savings", 4, "_skip")];
    expect(subsOf(ts, new Set(["internet"]), day).map((x) => [x.name, x.amount])).toEqual([["Apple", 10.99], ["Apple", 2.99]]);
  });
  test("once a year counts, a twelfth at a time", () => {
    const s = subsOf([T("2025-11-03", -139, "Amazon Prime"), T("2026-11-03", -139, "Amazon Prime"), T("2026-12-01", -20, "Amazon Prime")], none, day); expect(s).toHaveLength(1); expect(s[0]).toMatchObject({ every: "year", amount: 139 }); expect(perMonth(s[0])).toBeCloseTo(11.58, 2);
    expect(subsTotal([...s, ...subsOf(monthly([10, 10, 10], "Hulu"), none, day)])).toBe(21.58);
  });
});

const E = (key: string, name: string, group: string): Envelope => ({ key, name, group, order: 0, archived: false });
const ENV = [E("groceries", "Groceries", "food"), E("dining", "Dining Out", "food"), E("fuel", "Fuel", "transport"), E("rent", "Rent", "housing"), E("ef", "Emergency Fund", "debtsave")];
const RENT: Bill = { id: "rent", type: "expense", name: "Rent", amount: 1400, dueDay: 1, cadence: "monthly", dueMonth: null, anchorDate: "", categoryId: "rent" };
const S = (date: string, amount: number, cat: string | null) => ({ date, amount, cat });
function week(sorted: ReturnType<typeof S>[], o: { today?: string; start?: string; begin?: string | null } = {}) {
  const today = o.today ?? "2027-01-17", bm = budgetMonth({ envelopes: ENV, bills: [RENT] }, today.slice(0, 7), today, sorted, { amounts: { groceries: 600, dining: 120, fuel: 160, rent: 1400, ef: 300 } });
  return weekMoney({ today, start: o.start ?? "2027-01-18", begin: o.begin === undefined ? "2027-01" : o.begin, sorted, names: new Map(ENV.map((e) => [e.key, e.name])), income: new Set(["income"]), debt: new Set(["ef"]), bills: [RENT], bm,
    pp: { live: 412, next: { start: "2027-01-22", in: 1600 } } as Paycheck, due: [{ id: "n", name: "Internet", amount: 65, date: "2027-01-21", paid: false }, { id: "x", name: "Phone", amount: 40, date: "2027-01-19", paid: true }, { id: "far", name: "Water", amount: 30, date: "2027-01-30", paid: false }], up: [] });
}
describe("Sunday's money page", () => {
  const sorted = [S("2027-01-02", -1400, "rent"), S("2027-01-05", -300, "groceries"), S("2027-01-12", -180, "groceries"), S("2027-01-13", -96.4, "fuel"), S("2027-01-14", -139, "dining"), S("2027-01-15", -20, null), S("2027-01-16", 12, "groceries"), S("2027-01-16", 1600, "income"), S("2027-01-16", -200, "_skip"), S("2027-01-17", -300, "ef")];
  test("last week: everyday spending only, refunds counted back, the unsorted named", () => {
    const w = week(sorted); expect([w.from, w.to, w.partial, w.spent]).toEqual(["2027-01-11", "2027-01-17", false, 180 + 96.4 + 139 + 20 - 12]); expect(w.top.map((t) => [t.name, t.amount])).toEqual([["Groceries", 168], ["Dining Out", 139], ["Fuel", 96.4], ["Not sorted yet", 20]]);
  });
  test("this week's bills and payday; paid ones and far ones left out", () => { const w = week(sorted); expect(w.bills.map((b) => b.name)).toEqual(["Internet"]); expect(w.pay).toEqual({ date: "2027-01-22", amount: 1600 }); });
  test("what to watch: over first, then what's going fast", () => { expect(week(sorted).watch.map((x) => [x.name, x.over])).toEqual([["Dining Out", true], ["Groceries", false]]); expect(week([S("2027-01-12", -150, "fuel")]).watch.map((x) => [x.name, x.left])).toEqual([["Fuel", 10]]); expect(week([S("2027-01-12", -150, "fuel")], { today: "2027-01-31", start: "2027-02-01" }).watch, "at the end of the month that's fine").toEqual([]); });
  test("only a good comparison is said", () => { const less = [S("2027-01-05", -300, "groceries"), S("2027-01-12", -180, "groceries")]; expect(week(less).less).toBe(120); expect(week([S("2027-01-05", -100, "groceries"), S("2027-01-12", -180, "groceries")]).less).toBe(0); });
  test("the first Sunday: only since he started, and no comparison with December", () => { const w = week([S("2026-12-22", -900, "groceries"), S("2026-12-30", -500, "groceries"), S("2027-01-02", -80, "groceries")], { today: "2027-01-03", start: "2027-01-04" }); expect([w.from, w.partial, w.spent, w.less]).toEqual(["2027-01-01", true, 80, 0]); });
  test("the text to Abby: short, plain, and nothing bossy", () => {
    expect(moneyText(week(sorted), "2027-01-17", "January")).toBe(["Our money this week:", "We spent $423: Groceries $168, Dining Out $139, Fuel $96.", "$177 left in January's buckets.", "Coming up: Internet $65 Thursday and payday Friday.", "Dining Out is $19 over."].join("\n"));
    expect(moneyText(week([S("2027-01-02", -80, "groceries")], { today: "2027-01-03", start: "2027-01-04" }), "2027-01-03", "January")).toMatch(/^Our money this week:\nWe spent \$80 so far\.\n\$800 left in January's buckets\./);
  });
  test("nothing to say: no page", () => { const w = week([]); expect(worthMoney({ ...w, bills: [], pay: null })).toBe(false); expect(worthMoney(w)).toBe(true); });
});

describe("on the phone", () => {
  const row = (r: Partial<BudgetRow> & Pick<BudgetRow, "id" | "kind">): BudgetRow => ({ updated_at: "2027-01-01T00:00:00Z", ...r });
  test("off until he starts a month; then it's there", async () => {
    await db.bank.put({ key: "status", data: { accounts: [{ account_id: "j", item_id: "i", name: "Joint Checking", subtype: "checking", current: 900, available: 900, updated: Date.now() }], items: [{ item_id: "i", last_sync: Date.now() }] }, updated_at: "x" });
    await db.budget.bulkPut([row({ id: "env:g", kind: "envelope", key: "g", name: "Groceries", group: "food", order: 0 }), row({ id: "plan:2027-01", kind: "plan", month: "2027-01", amounts: { g: 500 } }), row({ id: "bill:p", kind: "bill", type: "income", name: "Pay", amount: 1500, cadence: "biweekly", anchorDate: "2027-01-08", dueDay: 0 }), row({ id: "sort:a", kind: "sort", txn: "a", categoryId: "g" })]);
    await db.txns.put({ id: "a", item_id: "i", account_id: "j", date: "2027-01-13", month: "2027-01", amount: -75, name: "", merchant: "WinCo", pending: false, hint: "", updated_at: "x" });
    expect(await moneyWeek("2027-01-17", "2027-01-18")).toBeNull(); await db.budget.put(row({ id: "prefs", kind: "prefs", start: "2027-01" }));
    expect(await moneyWeek("2027-01-17", "2027-01-18")).toMatchObject({ spent: 75, left: 425, live: 900, until: "2027-01-22", pay: { date: "2027-01-22", amount: 1500 } });
    await db.budget.put(row({ id: "prefs", kind: "prefs", start: "2027-02" })); expect(await moneyWeek("2027-01-17", "2027-01-18")).toBeNull();
  });
});
