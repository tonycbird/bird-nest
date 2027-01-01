/* The money audit (Jan 1, 2027). The bugs in the list ("Perch money audit"), by their number there. Of these 53 tests, 49 fail on the
   version before (git tag before-money-fixes); the other four keep what already worked. The rest of the list: the helper's (4, 6, 7,
   10) in tests/e2e/push-helper.it.mjs and bank-helper.it.mjs; the ones on a screen (4, 5, 16, 24, 25, 34, 36) in
   tests/e2e/money-audit.e2e.cjs; two devices (15) in twoway; the bank first (38) in bank. The month that found most of them: fake-month. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>, ls = new Map<string, string>();
  (g.process as { env: Record<string, string> }).env.TZ = "America/Los_Angeles";
  const store: Record<string, unknown> = { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); store[k] = v; }, removeItem: (k: string) => { ls.delete(k); delete store[k]; } }; // its keys can be listed, as in a browser
  g.localStorage = store;
  return { now: "2027-01-20", heard: true, ls };
});
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => said.now }));
vi.mock("../src/lib/sync", async (orig) => ({ ...(await orig<typeof import("../src/lib/sync")>()), heardFromOthers: () => said.heard }));

import { db, type BudgetRow } from "../src/lib/db";
import * as B from "../src/lib/budget";
import { balanceOf, everydayRows } from "../src/lib/budget-rows";
import { billBuzzes, syncBills } from "../src/lib/bill-buzz";
import { lowBuzzes } from "../src/lib/low";
import { setPushPrefs, turnOffPush } from "../src/lib/push";
import { fmtMoney, placeBillBlocks } from "../src/lib/money";
import { paydayOf } from "../src/lib/money-words";
import { makeCtx, nextPayday, sortOf } from "../src/lib/money-core.js";
import { payoff, saveDebt, cardsNow, debtStore, withBank, type Debt } from "../src/lib/debt";

const AT = "2026-12-20T00:00:00Z", WAGE = { hint: "INCOME_WAGES" };
const env = (key: string, name: string, group: string): BudgetRow => ({ id: "env:" + key, kind: "envelope", key, name, group, order: 0, archived: false, updated_at: AT });
const bill = (id: string, name: string, amount: number, dueDay: number, categoryId: string, o: Partial<BudgetRow> = {}): BudgetRow => ({ id: "bill:" + id, kind: "bill", type: "expense", name, amount, dueDay, cadence: "monthly", dueMonth: null, anchorDate: "", categoryId, variesBy: 0, updated_at: AT, ...o });
const PAY = bill("pay", "Pay", 2000, 0, "", { type: "income", cadence: "biweekly", anchorDate: "2026-04-03" }); // Dec 25, Jan 8, Jan 22, Feb 5
const TITHE = bill("tithe", "Tithe", 200, 0, "giving", { cadence: "biweekly", anchorDate: "2027-01-10" });
const ENV = [["rent", "Rent", "housing"], ["power", "Power", "housing"], ["net", "Internet", "housing"], ["ins", "Insurance", "insurance"], ["med", "Medical", "insurance"], ["giving", "Giving", "giving"], ["chase", "Chase", "debtsave"], ["groceries", "Groceries", "food"], ["house", "Household", "personal"], ["cloth", "Clothing", "personal"], ["phone", "Phone", "personal"], ["income", "Income", "income"]].map(([k, n, g]) => env(k, n, g));
let n = 0;
const T = (date: string, amount: number, merchant: string, cat: string | null = null, o: Record<string, unknown> = {}) => ({ id: "t" + ++n, item_id: "i", account_id: "joint", date, month: date.slice(0, 7), amount, name: merchant.toUpperCase(), merchant, pending: false, hint: "", updated_at: AT, put: cat, ...o });
const CHECK = T("2026-12-25", 2000, "Payroll", null, WAGE);
const status = (balance: number, item: Record<string, unknown> = {}, acc: Record<string, unknown> = {}) => ({ ok: true, items: [{ item_id: "i", env: "production", status: "ok", last_sync: Date.now(), inst_name: "ICCU", error: "", update_status: "", ...item }], accounts: [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "1", type: "depository", subtype: "checking", current: balance, available: balance, updated: Date.now(), ...acc }], seq: 1, count: 1, newest: null });
async function world(day: string, rows: BudgetRow[], txns: ReturnType<typeof T>[] = [CHECK], o: { bank?: number; start?: string; plan?: Record<string, number> } = {}) {
  said.now = day; await Promise.all([db.budget.clear(), db.txns.clear(), db.bank.clear(), db.money.clear(), db.blocks.clear()]);
  await db.budget.bulkPut([...ENV, PAY, ...rows, { id: "prefs", kind: "prefs", groups: [], start: o.start ?? "2027-01", updated_at: AT } as BudgetRow, { id: "plan:2027-01", kind: "plan", month: "2027-01", amounts: o.plan ?? { rent: 1250, power: 140, groceries: 600, house: 80 }, carry: {}, updated_at: AT },
    ...txns.filter((t) => t.put).map((t) => ({ id: "sort:" + t.id, kind: "sort" as const, txn: t.id, categoryId: t.put!, updated_at: AT }))]);
  await db.txns.bulkPut(txns.map(({ put, ...t }) => (void put, t)) as never); await db.bank.put({ key: "status", updated_at: AT, data: status(o.bank ?? 3000) } as never);
}
const paid = async (day: string, ahead: number, back: number) => Object.fromEntries((await B.dueBills(day, ahead, back)).map((b) => [`${b.name} ${b.date}`, b.paid]));
const live = async (day: string) => (await B.moneyNow(day))!.pp!.live;
const say = async (act: Record<string, unknown>) => ((await (await import("../src/lib/talk")).act(act as never)) as { text: string }).text;
beforeEach(() => { n = 100; said.heard = true; });

describe("1. which payment paid which bill", () => {
  it("rent paid on December 31 is January's: not due again, and not taken off twice", async () => {
    await world("2027-01-01", [bill("rent", "Rent", 1250, 1, "rent")], [CHECK, T("2026-12-31", -1250, "Zelle Uncle Bob", "rent")], { bank: 890 });
    expect(await paid("2027-01-01", 9, 0)).toEqual({ "Rent 2027-01-01": true }); expect(await live("2027-01-01")).toBe(890);
  });
  it("December's bill, paid January 2, is December's; January's is still to come", async () => {
    await world("2027-01-28", [bill("net", "Internet", 65, 30, "net")], [T("2026-12-01", -65, "Ziply", "net"), T("2027-01-02", -65, "Ziply", "net")], { start: "2026-12" });
    expect(await paid("2027-01-28", 9, 31)).toEqual({ "Internet 2026-12-30": true, "Internet 2027-01-30": false });
  });
  it("a co-pay isn't the dental plan, whatever its size", async () => {
    for (const copay of [-6.49, -25, -45, -120]) { await world("2027-01-08", [bill("dental", "Dental plan", 60, 10, "med")], [T("2026-12-10", -60, "Delta Dental", "med"), T("2027-01-06", copay, "Kootenai Clinic", "med")]); expect(await paid("2027-01-08", 9, 0), String(copay)).toEqual({ "Dental plan 2027-01-10": false }); }
  });
  it("two bills in one bucket: the payment goes to the one it fits", async () => { await world("2027-01-12", [bill("car", "Car insurance", 110, 12, "ins"), bill("life", "Life insurance", 35, 18, "ins")], [T("2027-01-11", -35, "Mutual Life", "ins")]); expect(await paid("2027-01-12", 9, 0)).toEqual({ "Car insurance 2027-01-12": false, "Life insurance 2027-01-18": true }); });
  it("a bill every two weeks: paying the first isn't paying the second", async () => { await world("2027-01-20", [TITHE], [T("2027-01-10", -200, "Heart Giving", "giving")]); expect(await paid("2027-01-20", 9, 12)).toEqual({ "Tithe 2027-01-10": true, "Tithe 2027-01-24": false }); });
  it("$25 more for the church isn't the next tithe; both at once are both", async () => {
    await world("2027-01-20", [TITHE], [T("2026-12-27", -200, "Heart Giving", "giving"), T("2027-01-10", -200, "Heart Giving", "giving"), T("2027-01-19", -25, "Heart Giving", "giving")]); expect((await paid("2027-01-20", 9, 0))["Tithe 2027-01-24"]).toBe(false);
    await world("2027-01-25", [TITHE], [T("2026-12-27", -200, "Heart Giving", "giving"), T("2027-01-24", -400, "Heart Giving", "giving")]); expect(await paid("2027-01-25", 0, 15)).toEqual({ "Tithe 2027-01-10": true, "Tithe 2027-01-24": true });
  });
  it("power is never the same twice, and any amount in its own bucket pays it; more than the least on a card does too", async () => {
    for (const a of [-48.1, -96.2, -231]) { await world("2027-01-14", [bill("power", "Power", 140, 12, "power")], [T("2026-10-12", -88, "Avista", "power"), T("2026-11-11", -139, "Avista", "power"), T("2026-12-12", -171, "Avista", "power"), T("2027-01-13", a, "Avista", "power")]); expect(await paid("2027-01-14", 0, 5), String(a)).toEqual({ "Power 2027-01-12": true }); }
    await world("2027-01-28", [bill("chase", "Chase", 85, 28, "chase")], [T("2026-12-28", -85, "Chase Epay", "chase"), T("2027-01-27", -300, "Chase Epay", "chase")]); expect(await paid("2027-01-28", 0, 0)).toEqual({ "Chase 2027-01-28": true });
  });
  it("one payment for two bills pays both; rent in two halves is paid when both are in", async () => {
    await world("2027-01-13", [bill("car", "Car insurance", 110.4, 12, "ins"), bill("life", "Life insurance", 35.25, 18, "ins")], [T("2027-01-12", -145.65, "State Farm", "ins")]); expect(await paid("2027-01-13", 9, 3)).toEqual({ "Car insurance 2027-01-12": true, "Life insurance 2027-01-18": true });
    const halves = [T("2026-12-01", -1250, "Zelle Uncle Bob", "rent"), T("2027-01-01", -625, "Zelle Uncle Bob", "rent")]; await world("2027-01-03", [bill("rent", "Rent", 1250, 1, "rent")], halves); expect(await paid("2027-01-03", 0, 5)).toEqual({ "Rent 2027-01-01": false });
    await world("2027-01-16", [bill("rent", "Rent", 1250, 1, "rent")], [...halves, T("2027-01-15", -625, "Zelle Uncle Bob", "rent")]); expect(await paid("2027-01-16", 0, 20)).toEqual({ "Rent 2027-01-01": true });
  });
  it("a payment the bank sent back didn't pay it", async () => {
    const dec = T("2026-12-01", -1250, "Landlord", "rent"), jan = T("2027-01-01", -1250, "Landlord", "rent"); await world("2027-01-05", [bill("rent", "Rent", 1250, 1, "rent")], [CHECK, dec, jan, T("2027-01-04", 1250, "Landlord", "rent")], { bank: 2000 });
    expect(await paid("2027-01-05", 0, 9)).toEqual({ "Rent 2027-01-01": false }); expect(await live("2027-01-05")).toBe(750);
    await world("2027-01-05", [bill("rent", "Rent", 1250, 1, "rent")], [CHECK, dec, jan, T("2027-01-04", 1250, "Returned Ach Landlord")]); expect(await paid("2027-01-05", 0, 9), "not placed yet").toEqual({ "Rent 2027-01-01": false });
    await world("2027-01-09", [bill("rent", "Rent", 1250, 1, "rent")], [CHECK, dec, jan, T("2027-01-04", 1250, "Landlord", "rent"), T("2027-01-07", -1250, "Landlord", "rent")]); expect(await paid("2027-01-09", 0, 9), "paid again").toEqual({ "Rent 2027-01-01": true });
  });
  it("a trip to a store isn't the store's yearly fee", async () => {
    const trips = Array.from({ length: 14 }, (_, i) => T(`2026-${i < 7 ? "11" : "12"}-${String(2 + (i % 7) * 4).padStart(2, "0")}`, -[182.4, 61.2, 240, 95.5, 64.1, 130, 48][i % 7], "Costco Whse", "groceries")), fee = [bill("club", "Costco card", 65, 20, "groceries", { cadence: "yearly", dueMonth: 1 })];
    await world("2027-01-18", fee, [T("2026-01-20", -65, "Costco Whse", "groceries"), ...trips, T("2027-01-09", -58.7, "Costco Whse", "groceries"), T("2027-01-16", -211, "Costco Whse", "groceries")]); expect(await paid("2027-01-18", 9, 0)).toEqual({ "Costco card 2027-01-20": false });
    await world("2027-01-21", fee, [T("2026-01-20", -65, "Costco Whse", "groceries"), ...trips, T("2027-01-20", -65, "Costco Whse", "groceries")]); expect(await paid("2027-01-21", 0, 3)).toEqual({ "Costco card 2027-01-20": true });
  });
  it("a bill he only just added: a small co-pay doesn't pay it; its own bill, a little off, does", async () => {
    await world("2027-01-08", [bill("dental", "Dental plan", 60, 10, "med")], [T("2027-01-06", -25, "Kootenai Clinic", "med")]); expect(await paid("2027-01-08", 9, 0)).toEqual({ "Dental plan 2027-01-10": false });
    await world("2027-01-14", [bill("power", "Power", 90, 12, "power")], [T("2027-01-12", -131, "Avista", "power")]); expect(await paid("2027-01-14", 0, 5)).toEqual({ "Power 2027-01-12": true });
  });
  it("he changes what a bill costs: the months he already paid stay paid", async () => {
    await world("2027-01-20", [bill("phone", "Phone", 98, 4, "phone")], [...["2026-11-04", "2026-12-04", "2027-01-04"].map((d) => T(d, -92, "T-Mobile", "phone")), T("2026-12-20", -35, "Best Buy", "phone")]); expect(await paid("2027-01-20", 0, 20)).toEqual({ "Phone 2027-01-04": true });
  });
  it("the bank's copy starts on December 20: a bill due before that isn't late", async () => { await world("2027-01-04", [bill("net", "Internet", 65, 15, "net")], [T("2026-12-20", -40, "WinCo", "groceries"), CHECK], { bank: 1000, start: "2026-12" }); expect(await live("2027-01-04")).toBe(1000); });
});

it("2. a check that lands two days early is counted once, and has to last to the payday after", async () => {
  const txns = [CHECK, T("2027-01-08", 2000, "Payroll", null, WAGE), T("2027-01-20", 2000, "Payroll", null, WAGE)];
  for (const day of ["2027-01-20", "2027-01-21", "2027-01-22", "2027-01-24", "2027-01-25"]) { await world(day, [], txns, { bank: 2400 }); const m = (await B.moneyNow(day))!; expect([m.pp!.live, m.pp!.next.start], day).toEqual([2400, "2027-02-05"]); }
  await world("2027-01-21", [bill("big", "Big bill", 2600, 23, "house")], txns, { bank: 2400 }); expect((await B.moneyNow("2027-01-21"))!.low!.low).toMatchObject({ date: "2027-01-23", short: 200 }); // and the warning sees it
});
it("3. a late bill still counts after the next payday", async () => { await world("2027-01-09", [bill("power", "Power", 140, 6, "power")], [CHECK, T("2027-01-08", 2000, "Payroll", null, WAGE)], { bank: 2000 }); expect(await live("2027-01-09")).toBe(1860); expect((await B.moneyNow("2027-01-09"))!.low!.days[0].balance).toBe(1860); });
it("4. a balance is as old as the bank's last word, not as the last time Perch asked", () => {
  const ids = new Set(["joint"]), old = Date.now() - 5 * 864e5;
  expect(balanceOf(status(1840, { status: "login", bank_at: old }) as never, ids)).toBeNull(); expect(balanceOf(status(1840, { bank_at: old }) as never, ids)).toBeNull();
  const fresh = Date.now() - 9 * 3600e3; expect(balanceOf(status(1840, { bank_at: fresh }) as never, ids)).toEqual({ balance: 1840, at: fresh });
});
describe("8, 9, 14, 29, 32. the alerts the phone plans", () => {
  const t = (iso: string) => new Date(iso).getTime(), due = (id: string, date: string, amount = 1200) => ({ id, name: id, amount, date, paid: false });
  it("8. two bills on one morning keep a tag each, and a bill's own two share one", () => { const b = billBuzzes([due("rent", "2027-02-03"), due("power", "2027-02-03")], t("2027-02-01T07:00"), "2027-02-01"); expect(new Set(b.map((x) => x.tag)).size).toBe(2); expect(new Set(b.filter((x) => x.id.startsWith("bill:rent")).map((x) => x.tag)).size).toBe(1); });
  it("9. ten bills in nine days: twenty alerts", () => { const b = billBuzzes(Array.from({ length: 10 }, (_, i) => due("b" + i, `2027-02-${String(4 + (i % 6)).padStart(2, "0")}`)), t("2027-02-01T07:00"), "2027-02-01"); expect(b).toHaveLength(20); });
  it("14. $200 from the cash machine isn't the $200 tithe", async () => { await world("2027-01-23", [TITHE], [T("2027-01-10", -200, "Heart Giving", "giving"), T("2027-01-21", -200, "ATM Withdrawal", null, { hint: "TRANSFER_OUT_WITHDRAWAL" })]); expect(await paid("2027-01-23", 3, 0)).toEqual({ "Tithe 2027-01-24": false }); });
  it("14. nor is $65 to a friend the internet; the internet's own $65 is", async () => {
    const past = ["2026-11-14", "2026-12-14"].map((d) => T(d, -65, "Ziply Fiber", "net")), net = [bill("net", "Internet", 65, 14, "net")];
    await world("2027-01-13", net, [...past, T("2027-01-11", -65, "Venmo")]); expect(await paid("2027-01-13", 3, 0)).toEqual({ "Internet 2027-01-14": false });
    await world("2027-01-13", net, [...past, T("2027-01-12", -65, "Ziply Fiber")]); expect(await paid("2027-01-13", 3, 0)).toEqual({ "Internet 2027-01-14": true });
    await world("2027-01-03", [bill("rent", "Rent", 1250, 1, "rent")], [T("2026-12-01", -1250, "Zelle Uncle Bob", "rent"), T("2027-01-02", -1250, "Check")]); expect(await paid("2027-01-03", 0, 3), "rent, by check this time").toEqual({ "Rent 2027-01-01": true });
  });
  it("29. opened at 7:59, or right at 8: the 8:00 alert is still in the list", () => { for (const at of ["2027-02-03T07:59:20", "2027-02-03T07:59:59", "2027-02-03T08:00:20"]) expect(billBuzzes([due("rent", "2027-02-03")], t(at), "2027-02-03").map((x) => x.id), at).toEqual(["bill:rent:2027-02-03:day"]); expect(billBuzzes([due("rent", "2027-02-03")], t("2027-02-03T08:05"), "2027-02-03")).toEqual([]); });
  it("29. the low-balance one too", () => { const l = { date: "2027-02-09", short: 120, why: null, before: 0, need: 120, sure: true, aDay: null }, a = lowBuzzes(l, "2027-02-02", t("2027-02-02T20:00"), null); expect(a.items[0].at).toBe(t("2027-02-03T08:00")); expect(lowBuzzes(l, "2027-02-03", t("2027-02-03T07:59:30"), a.mark).items.map((x) => x.id)).toEqual(["bill:low:2027-02-09:1", "bill:low:2027-02-09:2"]); });
  it("32. a balance from four days before says which day it's from", () => { const b = billBuzzes([due("rent", "2027-02-05")], t("2027-02-01T07:00"), "2027-02-01", { pp: { next: { start: "2027-02-12" }, coming: 0 }, bank: { balance: 300, at: t("2027-02-01T06:00") } } as never); expect(b.find((x) => x.id.endsWith(":day"))!.body).toBe("On Monday the bank had $300. Bills through Friday are $1,200."); });
});
describe("what reaches the helper", () => {
  const sent: { op: string; ids: string[] }[] = [];
  beforeEach(async () => { sent.length = 0; vi.stubGlobal("fetch", async (u: string, o: { body: string }) => { const b = JSON.parse(o.body); sent.push({ op: u.split("/").pop()!, ids: (b.items ?? []).map((i: { id: string }) => i.id) }); return new Response("{}"); }); localStorage.setItem("nest:focus", JSON.stringify({ money: true, bills: true })); setPushPrefs({ on: true });
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-02T09:00:00-08:00")); await world("2027-01-02", [bill("rent", "Rent", 1250, 1, "rent"), bill("power", "Power", 140, 6, "power")], [CHECK, T("2027-01-01", -1250, "Zelle Uncle Bob", "rent")]); });
  const plan = () => sent.filter((x) => x.op === "schedule").at(-1)?.ids.filter((x) => x.endsWith(":day")) ?? [], done = () => { vi.useRealTimers(); vi.unstubAllGlobals(); setPushPrefs({ on: false }); };
  it("5. buzzing off and on again plans every bill alert again", async () => { try { await syncBills(true); expect(plan()).toContain("bill:power:2027-01-06:day"); sent.length = 0; await syncBills(); expect(sent).toEqual([]); await turnOffPush(); setPushPrefs({ on: true }); sent.length = 0; await syncBills(); expect(plan()).toContain("bill:power:2027-01-06:day"); } finally { done(); } });
  it("34. Perch stays closed for a month: February's rent alert is planned already", async () => { try { await syncBills(true); expect(plan()).toEqual(["bill:power:2027-01-06:day", "bill:rent:2027-02-01:day", "bill:power:2027-02-06:day"]); } finally { done(); } });
});
it("11. “can we afford it?” goes by the same number as Today", async () => { await world("2027-01-12", [], [CHECK, T("2027-01-08", 2000, "Payroll", null, WAGE)], { bank: 300 }); expect(await say({ k: "afford", q: { what: "tires", amount: 500, kind: "other" } })).toMatch(/^Not this paycheck\. \$300 is all that's free/); });
it("12. a bigger check is one check", async () => {
  await world("2027-01-15", [], [CHECK, T("2027-01-08", 2080, "Payroll", null, WAGE)]); expect((await B.moneyNow("2027-01-15"))!.inc).toMatchObject({ total: 6080, extra: 0 });
  await world("2027-01-09", [], [CHECK, T("2027-01-08", 1690, "Payroll", null, WAGE), T("2027-01-08", 400, "Payroll Two", null, WAGE)]); expect((await B.moneyNow("2027-01-09"))!.inc.total).toBe(6090);
});
it("13. no month is skipped, however far it looks", async () => {
  await world("2027-01-30", [bill("net", "Internet", 65, 15, "net")]); expect((await B.dueBills("2027-01-30", 30, 0)).map((b) => b.date)).toEqual(["2027-02-15"]);
  await world("2027-03-02", [bill("net", "Internet", 65, 26, "net")]); expect((await B.dueBills("2027-03-02", 14, 31)).map((b) => b.date)).toEqual(["2027-02-26"]);
  await world("2027-01-05", [bill("net", "Internet", 65, 26, "net")]); expect((await B.dueBills("2027-01-05", 0, 40)).map((b) => b.date)).toEqual(["2026-11-26", "2026-12-26"]);
});
it("15. a device that hasn't heard from the others yet doesn't write its own month", async () => {
  const feb = async () => db.budget.get("plan:2027-02"); await world("2027-02-01", [], [...["2026-11-05", "2026-12-05", "2027-01-05"].map((d) => T(d, -100, "WinCo", "groceries")), T("2027-01-22", 2000, "Payroll", null, WAGE)]);
  said.heard = false; await B.refreshNestMoney("2027-02-01"); expect(await feb()).toBeUndefined();
  expect((await B.moneyNow("2027-02-01"))!.rows.find((r) => r.key === "groceries")!.planned).toBeGreaterThan(0); // it still shows a month
  said.heard = true; await B.refreshNestMoney("2027-02-01"); expect((await feb())?.from).toBe("suggested");
});
describe("16. “Pay X” on Today", () => {
  const today = async (day: string) => { await B.refreshNestMoney(day); await placeBillBlocks(day); return (await db.blocks.where("day").equals(day).toArray()).filter((b) => !b.deleted_at).map((b) => b.title).sort(); };
  it("not for one he marked the day before, one the bank shows, or one due the 31st that's paid", async () => {
    await world("2027-01-12", [bill("phone", "Phone", 92, 15, "phone")]); await B.markBillPaid({ id: "phone", amount: 92, date: "2027-01-15" }, "2027-01-12"); said.now = "2027-01-15"; expect(await today("2027-01-15")).toEqual([]);
    await world("2027-02-28", [bill("loan", "Student loan", 250, 31, "house")], [T("2027-02-26", -250, "Nelnet", "house")]); expect(await today("2027-02-28")).toEqual([]);
    await world("2027-02-01", [bill("rent", "Rent", 1250, 1, "rent")], [T("2027-02-01", -1250, "Zelle Uncle Bob")]); expect(await today("2027-02-01")).toEqual([]); // in the bank, not placed yet
  });
  it("for one due on payday, and for one due every two weeks", async () => { await world("2027-01-08", [bill("rent", "Rent", 1250, 8, "rent")]); expect(await today("2027-01-08")).toEqual(["Pay Rent"]); await world("2027-01-24", [TITHE]); expect(await today("2027-01-24")).toEqual(["Pay Tithe"]); });
  it("comes off when it's paid, and back with Undo", async () => { await world("2027-01-12", [bill("power", "Power", 140, 12, "power")]); expect(await today("2027-01-12")).toEqual(["Pay Power"]); const undo = await B.markBillPaid({ id: "power", amount: 140, date: "2027-01-12" }, "2027-01-12"); expect(await today("2027-01-12")).toEqual([]); await undo(); expect(await today("2027-01-12")).toEqual(["Pay Power"]); });
});
describe("the four he said yes to", () => {
  it("17. a bill that was never paid stays, everywhere the same, until it's paid or he says so", async () => {
    const power = bill("power", "Power", 140, 12, "power"); await world("2027-02-03", [power], [CHECK, T("2026-12-12", -140, "Avista", "power")]); localStorage.setItem("nest:focus", JSON.stringify({ money: true, bills: true }));
    const { billsLineText } = await import("../src/screens/Bills"), list = async () => (await B.openBills("2027-02-03")).map((b) => `${b.name} ${b.date}`);
    expect(await list()).toEqual(["Power 2027-01-12"]); expect(billsLineText(await B.billsNow("2027-02-03"), "2027-02-03")).toBe("Power · $140 · late"); expect(await live("2027-02-03")).toBe(2860);
    expect(await say({ k: "ask", q: "bills" })).toContain("Late: Power $140"); await B.markBillPaid({ id: "power", amount: 140, date: "2027-01-12" }, "2027-02-03"); expect(await list()).toEqual([]);
  });
  it("18. moving one trip moves that one; new ones follow, and Undo puts it all back", async () => {
    const trips = ["2026-12-20", "2027-01-05", "2027-01-15"].map((d) => T(d, -100, "WinCo")); await world("2027-01-20", [{ id: "label:winco", kind: "label", key: "winco", categoryId: "groceries", updated_at: AT }], [CHECK, ...trips]);
    const where = async () => { const t = (await B.tonight("2027-01-20"))!; return t.purchases.filter((x) => x.merchant === "WinCo").map((x) => `${x.date.slice(5)} ${x.cat}`).sort(); };
    const undo = await B.sortPurchase(trips[2] as never, "house"); expect(await where()).toEqual(["01-05 groceries", "01-15 house", "12-20 groceries"]);
    const { put, ...next } = T("2027-01-20", -40, "WinCo"); void put; await db.txns.put(next as never); expect(await where()).toContain("01-20 house"); await db.txns.delete(next.id);
    await undo(); expect(await where()).toEqual(["01-05 groceries", "01-15 groceries", "12-20 groceries"]);
  });
  it("18. the ones with no bucket yet go along", async () => { const trips = ["2027-01-05", "2027-01-15"].map((d) => T(d, -30, "Corner Shop")); await world("2027-01-20", [], [CHECK, ...trips]); await B.sortPurchase(trips[1] as never, "house"); expect((await B.tonight("2027-01-20"))!.queue).toHaveLength(0); });
  it("1. “Paid” on one of two tithes is that one", async () => {
    await world("2027-01-11", [TITHE]); const undo = await B.markBillPaid({ id: "tithe", amount: 200, date: "2027-01-10" }, "2027-01-11"); expect(await paid("2027-01-11", 14, 5)).toEqual({ "Tithe 2027-01-10": true, "Tithe 2027-01-24": false });
    await B.markBillPaid({ id: "tithe", amount: 200, date: "2027-01-24" }, "2027-01-11"); expect(await paid("2027-01-11", 14, 5)).toEqual({ "Tithe 2027-01-10": true, "Tithe 2027-01-24": true }); await undo(); expect(await paid("2027-01-11", 14, 5)).toEqual({ "Tithe 2027-01-10": false, "Tithe 2027-01-24": true });
    await world("2027-01-23", [TITHE, { id: "mark:tithe_2027-01", kind: "mark", billId: "tithe", month: "2027-01", amount: 200, date: "2027-01-22", updated_at: AT }]); expect(await paid("2027-01-23", 3, 15), "a mark from before").toEqual({ "Tithe 2027-01-10": false, "Tithe 2027-01-24": true });
  });
});
it("19. a check he deposits by phone isn't money back on the phone bill", () => {
  const ctx = makeCtx({ envelopes: [{ key: "phone", name: "Phone", group: "personal" }, { key: "income", name: "Income", group: "income" }] as never, labels: [{ key: "mobile", categoryId: "phone" }] }), t = (merchant: string, amount: number) => sortOf({ id: "x", amount, merchant, name: merchant.toUpperCase(), hint: "" } as never, ctx).cat;
  expect([t("Mobile Deposit", 180), t("Mobile Check Deposit", 180), t("T-Mobile", -92)]).toEqual([null, null, "phone"]);
});
it("20. $80 from a bucket with nothing planned comes off “left to spend”", async () => { await world("2027-01-20", [], [T("2027-01-18", -80, "Old Navy", "cloth")]); const rows = (await B.moneyNow("2027-01-20"))!.rows; expect(everydayRows({ rows } as never, []).reduce((a, r) => a + r.left, 0)).toBe(rows.reduce((a, r) => a + r.left, 0)); });
it("21. “the power bill is $180” moves the month's plan, and Undo puts both back", async () => { await world("2027-01-09", [bill("power", "Power", 140, 12, "power")]); const undo = await B.setBillAmount("power", 180), now = async () => [(await db.budget.get("bill:power"))!.amount, (await db.budget.get("plan:2027-01"))!.amounts!.power]; expect(await now()).toEqual([180, 180]); await undo(); expect(await now()).toEqual([140, 140]); });
describe("22. “paid Chase” is the payment he just made", () => {
  const chase = [bill("chase", "Chase", 85, 11, "chase")], open = async (day: string) => Object.entries(await paid(day, 25, 45)).filter(([, p]) => p).map(([k]) => k);
  it("this month's, not last month's", async () => { await world("2027-01-20", chase, [CHECK], { start: "2026-12" }); expect(await say({ k: "paid", bill: "Chase" })).toBe("Marked Chase paid. One less thing."); expect(await open("2027-01-20")).toEqual(["Chase 2027-01-11"]); });
  it("said twice, or after the bank has shown it, it's still one payment: next month's alert stays", async () => {
    await world("2027-01-25", chase); await say({ k: "paid", bill: "Chase" }); expect(await say({ k: "paid", bill: "Chase" })).toBe("Chase is already marked paid for this month."); expect(await open("2027-01-25")).toEqual(["Chase 2027-01-11"]);
    await world("2027-01-12", [TITHE], [T("2027-01-10", -200, "Heart Giving", "giving")]); expect(await say({ k: "paid", bill: "Tithe" })).toBe("Tithe is already marked paid, the one due Jan 10."); expect(await open("2027-01-12")).toEqual(["Tithe 2027-01-10"]);
  });
  it("early, it's the next one, and Perch says which", async () => { await world("2027-01-24", [bill("rent", "Rent", 1250, 1, "rent")], [CHECK, T("2027-01-01", -1250, "Zelle Uncle Bob", "rent")]); expect(await say({ k: "paid", bill: "Rent" })).toBe("Marked Rent paid, the one due Feb 1. One less thing."); });
});
it("23. “compared with usual” counts a refund, as the bucket does", async () => { await world("2027-01-20", [], [T("2027-01-04", -100, "WinCo", "groceries"), T("2027-01-06", 30, "WinCo", "groceries")]); await B.refreshNestMoney("2027-01-20"); expect((await db.money.get("summary"))!.data.trends!.rows.find((r) => r.id === "groceries")!.now).toBe(70); });
it("26. what was in a bucket he undid asks again", async () => { await world("2027-01-20", []); const { key, undo } = await B.saveBucket({ name: "Dog", group: "personal", amount: 45, month: "2027-01" }), { put, ...t } = T("2027-01-18", -33.5, "Petco"); void put; await db.txns.put(t as never); await B.sortPurchase(t as never, key, false); expect((await B.tonight("2027-01-20"))!.queue).toHaveLength(0); await undo(); expect((await B.tonight("2027-01-20"))!.queue.map((x) => x.id)).toEqual([t.id]); });
it("27. un-tapping “moved to cards” puts the card back; tapping it again takes it off once", async () => {
  const J = await import("../src/lib/job-money"), { jobStore } = await import("../src/lib/jobs"); said.now = "2027-01-10"; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-01-10T19:00:00-08:00")); await db.bank.clear();
  await saveDebt({ name: "Visa Platinum", kind: "card", balance: 1000, rate: 18, min: 50 }); await jobStore.save({ id: "j1", client: "Pat", what: "Deck", made: 1, doneAt: 2, paidAt: 3, split: { labor: 40000, back: 0, cents: { tax: 10000, cards: 18000, savings: 6000, hunting: 6000 }, moved: {}, day: "2027-01-10" } } as never);
  const bal = async () => (await cardsNow())[0].balance; await J.movedIt("j1", "cards"); expect(await bal()).toBe(820); const undo = await J.unmove("j1", "cards"); expect(await bal()).toBe(1000); await undo(); expect(await bal()).toBe(820); await J.unmove("j1", "cards"); await J.movedIt("j1", "cards"); expect(await bal()).toBe(820);
  for (const d of await debtStore.all()) await debtStore.remove(d.id); vi.useRealTimers();
});
describe("28. the cards", () => {
  const D = (name: string, balance: number, o = {}): Debt => ({ id: name, name, kind: "card", balance, rate: 20, min: null, at: "2026-12-01", made: 1, log: [{ day: "2026-12-01", balance }], ...o }) as never, VISA = { name: "Visa Platinum", type: "credit", subtype: "credit card", current: 5300, updated: new Date("2027-01-10T20:00:00-08:00").getTime() };
  it("each of the bank's cards is the one he means", () => { const b = (ds: Debt[], a = [VISA]) => withBank(ds, a).map((d) => d.balance); expect(b([D("Prime Visa", 400)])).toEqual([400]); expect(b([D("Prime Visa", 400), D("Visa Platinum", 1)])).toEqual([400, 5300]); expect(b([D("Visa", 1)])).toEqual([5300]); expect(b([D("Visa", 1), D("Platinum card", 2)])).toEqual([1, 5300]); });
  it("a balance from the evening is today's", () => { expect(withBank([D("Visa Platinum", 1)], [VISA])[0].at).toBe("2027-01-10"); });
  it("a student loan payment doesn't move the day the cards are gone", () => { const loan = { ...D("Student loan", 20000), kind: "loan", log: [{ day: "2027-01-05", balance: 20000, paid: 250 }] } as never as Debt; expect(payoff([D("Visa", 1500), loan], 300, "snowball", "2027-01-20").done).toBe(payoff([D("Visa", 1500)], 300, "snowball", "2027-01-20").done); });
});
it("30. cents stay on an exact amount of any size, and nothing is ever −$0", () => { expect([fmtMoney(1700.5), fmtMoney(1700), fmtMoney(85), fmtMoney(-1700.5), fmtMoney(1700.5, true), fmtMoney(-0.3, true), fmtMoney(-0.001)]).toEqual(["$1,700.50", "$1,700", "$85.00", "−$1,700.50", "$1,701", "$0", "$0.00"]); });
it("31. the payday card counts the same bills it adds up", async () => { await world("2027-01-08", [bill("power", "Power", 140, 12, "power"), bill("net", "Internet", 65, 14, "net")], [CHECK, T("2027-01-08", 2000, "Payroll", null, WAGE)], { bank: 2500 }); await B.markBillPaid({ id: "power", amount: 140, date: "2027-01-12" }, "2027-01-08"); const f = paydayOf((await B.moneyNow("2027-01-08"))!, "2027-01-08")!; expect([f.billCount, f.bills]).toEqual([2, 205]); }); // power is said, and still on its way out of the bank
describe("35. a bill he moves to another bucket", () => {
  const MOBILE = { id: "label:mobile", kind: "label" as const, key: "mobile", categoryId: "phone", updated_at: AT }, as = (b: BudgetRow, o = {}) => ({ id: b.id.slice(5), type: "expense", name: b.name, amount: b.amount, dueDay: b.dueDay, cadence: b.cadence, dueMonth: null, anchorDate: "", categoryId: b.categoryId, variesBy: 0, ...o }) as never;
  it("is still paid, and the next payment counts; Undo puts it all back", async () => {
    const b = bill("tmo", "T-Mobile", 92, 4, "phone"); await world("2027-01-20", [b, MOBILE], [CHECK, ...["2026-11-04", "2026-12-04", "2027-01-04"].map((d) => T(d, -92, "T-Mobile"))], { plan: { phone: 92, cloth: 0 } });
    const undo = await B.saveBill(as(b, { categoryId: "cloth" })), left = async () => Object.fromEntries((await B.moneyNow("2027-01-20"))!.rows.filter((r) => ["phone", "cloth"].includes(r.key)).map((r) => [r.key, [r.planned, r.spent]]));
    expect(await paid("2027-01-20", 0, 20)).toEqual({ "T-Mobile 2027-01-04": true }); expect(await live("2027-01-20")).toBe(3000); expect(await left()).toEqual({ phone: [0, 0], cloth: [92, 92] });
    const { put, ...next } = T("2027-02-04", -92, "T-Mobile"); void put; await db.txns.put(next as never); said.now = "2027-02-05"; expect(await paid("2027-02-05", 0, 5)).toEqual({ "T-Mobile 2027-02-04": true }); await db.txns.delete(next.id); said.now = "2027-01-20";
    await undo(); expect(await paid("2027-01-20", 0, 20)).toEqual({ "T-Mobile 2027-01-04": true }); expect(await left()).toEqual({ phone: [92, 92], cloth: [0, 0] });
  });
  it("one of two from the same insurance: the other one's payments stay", async () => {
    const life = bill("life", "Life insurance", 35.25, 18, "ins"); await world("2027-01-20", [life, bill("car", "Car insurance", 110.4, 12, "ins"), { ...MOBILE, id: "label:state farm", key: "state farm", categoryId: "ins" }], [CHECK, T("2027-01-12", -110.4, "State Farm"), T("2027-01-18", -35.25, "State Farm")]);
    await B.saveBill(as(life, { categoryId: "med" })); expect(await paid("2027-01-20", 0, 20)).toEqual({ "Car insurance 2027-01-12": true, "Life insurance 2027-01-18": true }); expect((await db.budget.get("label:state farm"))!.categoryId).toBe("ins");
  });
});
it("33. a monthly check on the 31st comes on the month's last day", () => { const d = nextPayday([{ type: "income", amount: 500, dueDay: 31, cadence: "monthly" }] as never, new Date(2027, 3, 10))!.date; expect([d.getMonth() + 1, d.getDate()]).toEqual([4, 30]); });
