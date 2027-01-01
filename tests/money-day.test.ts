/* Money in the day (Dec 27): the one number to live on, payday, tonight's purchases, the fresh start, and asking in Talk. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { payPeriod, type Bill } from "../src/lib/money-core.js";
import { dayWord, envNamed, moneyAnswer, moneyQ, moneySaid, paydayOf, tillLine, tillMath, type MoneyNow } from "../src/lib/money-words";
import { billBuzzes, paydayBuzz } from "../src/lib/bill-buzz";
import { balanceOf, dueBills, freshMonth, moneyNow, refreshNestMoney, sortPurchase, startFresh, tonight } from "../src/lib/budget";
import { likely } from "../src/ui/SortCard";
import { db } from "../src/lib/db";

let TODAY = "2026-12-28";
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => TODAY }));

const bill = (id: string, amount: number, dueDay: number, categoryId: string, o: Partial<Bill> = {}): Bill => ({ id, type: "expense", name: id, amount, dueDay, cadence: "", dueMonth: null, anchorDate: "", categoryId, variesBy: 0, ...o }) as Bill;
const pay = (id: string, amount: number): Bill => bill(id, amount, 0, "", { type: "income", cadence: "biweekly", anchorDate: "2026-04-03" });
const BILLS = [pay("his", 1573.7), pay("hers", 402.82), bill("Rent", 1700, 2, "rent"), bill("Internet", 65, 30, "internet"), bill("Phone", 95, 12, "phone"), bill("Visa", 500, 5, "visa")];
const S = (date: string, amount: number, cat: string | null, hint = "") => ({ date, amount, cat, hint });
const pp = (day: string, sorted: ReturnType<typeof S>[], o: Partial<Parameters<typeof payPeriod>[0]> = {}, paid: string[] = []) => payPeriod({ bills: BILLS, income: new Set(["income"]), optional: new Set(["visa"]), ...o }, day, sorted, (r) => paid.includes(r.id))!;

describe("the number to live on", () => {
  it("is what the bank has, less the bills still to come", () => {
    const p = pp("2026-12-28", [S("2026-12-25", 1976.52, "income")], { bank: { balance: 2100 } });
    expect(p).toMatchObject({ start: "2026-12-25", end: "2027-01-07", toCome: 1765, bank: 2100, hold: 0, live: 335, daysLeft: 11, liveDay: 30 });
    expect(tillLine(p, "2026-12-28")).toEqual({ text: "$335 till Jan 8", day: "$30 a day", short: false });
    expect(tillMath(p)).toEqual([{ label: "In the bank", amount: 2100 }, { label: "Bills still to come", amount: -1765 }]);
  });
  it("stays true when nothing has been sorted", () => {
    const messy = pp("2026-12-28", [S("2026-12-25", 1976.52, null, "INCOME_WAGES"), S("2026-12-26", -300, null), S("2026-12-27", -80, null)], { bank: { balance: 1800 } });
    expect(messy.live).toBe(35);
  });
  it("a paid bill is out of the bank already, so it isn't taken twice", () => {
    expect(pp("2026-12-31", [S("2026-12-30", -64.12, "internet")], { bank: { balance: 1900 } }, ["Internet"]).live).toBe(200);
  });
  it("rent that left the bank but isn't placed yet isn't taken twice; dinner at the same price isn't a bill", () => {
    const gone = [S("2027-01-02", -1700, null), S("2026-12-30", -64.4, null)];
    expect(pp("2027-01-03", gone, { bank: { balance: 336 } })).toMatchObject({ toCome: 0, live: 336 });
    expect(pp("2027-01-03", [S("2026-12-25", 1976.52, "income"), ...gone]).left).toBe(212.12); // the check's own math counts it once too
    expect(pp("2027-01-03", gone, { bank: { balance: 336 } }).bills.find((b) => b.id === "Rent")?.paid).toBe(false); // the list waits for his tap
    expect(pp("2026-12-31", [S("2026-12-30", -65, null, "FOOD_AND_DRINK_RESTAURANT")], { bank: { balance: 2000 } }).toCome).toBe(1765);
  });
  it("marked paid by hand, not in the bank yet: still on its way out for a few days", () => {
    const m = [{ recurringId: "Internet", date: "2026-12-30" }];
    expect(pp("2026-12-31", [], { bank: { balance: 1900 }, marks: m }, ["Internet"]).toCome).toBe(1765);
    expect(pp("2027-01-06", [], { bank: { balance: 1900 }, marks: m }, ["Internet"]).toCome).toBe(1700); // paid some other way: it never shows
  });
  it("payday morning, before the check lands: it counts the one on its way, once", () => {
    const early = pp("2026-12-25", [], { bank: { balance: 40 } });
    expect([early.coming, early.live]).toEqual([1976.52, 251.52]);
    const landed = pp("2026-12-25", [S("2026-12-25", 1573.7, null)], { bank: { balance: 2016.52 } }); // in the bank, not sorted and with no hint
    expect([landed.coming, landed.live]).toEqual([0, 251.52]);
  });
  it("keeps back what the next check can't carry", () => {
    const heavy = [pay("his", 1573.7), bill("Rent", 1700, 9, "rent")];
    const p = payPeriod({ bills: heavy, bank: { balance: 500 } }, "2026-12-28", [], () => false)!;
    expect(p.hold).toBe(126.3); expect(p.live).toBe(373.7);
    expect(tillMath(p).at(-1)).toEqual({ label: "Kept for Rent", amount: -126.3 });
  });
  it("short is said in words", () => { expect(tillLine(pp("2027-01-04", [], { bank: { balance: 1600 } }), "2027-01-04")).toEqual({ text: "$165 short till Friday", day: "", short: true }); });
  it("no fresh balance: the paycheck's own math, with what bills really cost", () => {
    const p = pp("2026-12-31", [S("2026-12-25", 1976.52, "income"), S("2026-12-30", -71.4, "internet"), S("2026-12-27", -60, "groceries"), S("2026-12-28", 10, "groceries"), S("2026-12-29", -25, null)], {}, ["Internet"]);
    expect([p.bank, p.billsTotal, p.spent, p.left, p.live]).toEqual([null, 1771.4, 75, 130.12, 130.12]);
  });
  it("an extra payoff he really made counts as gone", () => { expect(pp("2026-12-31", [S("2026-12-29", -200, "visa")]).spent).toBe(200); });
  it("a bill the check before already paid isn't charged to this one", () => { expect(pp("2026-12-28", [S("2026-12-24", -65, "internet")], {}, ["Internet"]).billsTotal).toBe(1700); });
  it("the balance: the smaller of the two the bank gives, only the budget's account, and only when it's fresh", () => {
    const now = Date.parse("2026-12-28T18:00:00Z"), acc = (id: string, current: number | null, available: number | null, updated: number) => ({ account_id: id, item_id: "i", name: id, mask: "", type: "depository", subtype: "checking", current, available, updated });
    const st = (a: unknown[]) => ({ accounts: a, items: [{ item_id: "i", last_sync: 0 }] }) as never;
    expect(balanceOf(st([acc("joint", 900, 850.5, now - 3600e3), acc("biz", 5000, 5000, now)]), new Set(["joint"]), now)?.balance).toBe(850.5);
    expect(balanceOf(st([acc("joint", 900, null, now - 3600e3)]), new Set(["joint"]), now)?.balance).toBe(900);
    expect(balanceOf(st([acc("joint", 900, 850, now - 40 * 3600e3)]), new Set(["joint"]), now)).toBeNull();
    expect(balanceOf(st([acc("joint", null, null, now)]), new Set(["joint"]), now)).toBeNull(); expect(balanceOf(undefined, new Set(["joint"]), now)).toBeNull();
  });
  it("every day of a year: never NaN, always a next payday, and whole days", () => {
    for (let t = Date.parse("2026-12-20"); t < Date.parse("2027-12-20"); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10), p = pp(d, [], { bank: { balance: 1234.56 } }); expect(Number.isFinite(p.live) && p.next.start > d && p.daysLeft >= 1 && p.daysLeft <= 14, d).toBe(true); expect(tillLine(p, d).text).not.toMatch(/NaN|undefined|-\$/); }
  });
});

const inc = (dates: string[]) => ({ paychecks: dates.map((date) => ({ date, expected: 1976.52, landed: 0, amount: 1976.52 })), extra: 0, expected: 0, total: 0 });
describe("payday", () => {
  it("the card shows on payday only", () => {
    const m = { pp: pp("2026-12-25", [S("2026-12-25", 1976.52, "income")], { bank: { balance: 2016.52 } }), inc: inc(["2026-12-25", "2027-01-08", "2027-01-22"]) };
    expect(paydayOf(m, "2026-12-25")).toMatchObject({ landed: true, in: 1976.52, bills: 1765, billCount: 2, live: 251.52, day: 17, until: "Jan 8", third: null });
    expect(paydayOf(m, "2026-12-26")).toBeNull();
    expect(moneySaid(m, "2026-12-25")).toBe("It's payday. After bills, that's about $17 a day until Jan 8.");
  });
  it("the third check of a month is pointed out", () => {
    const m = { pp: pp("2027-01-22", [], { bank: { balance: 100 } }), inc: inc(["2026-12-25", "2027-01-08", "2027-01-22"]) };
    expect(paydayOf(m, "2027-01-22")?.third).toBe("January");
  });
  it("one buzz, 8 AM on payday, and none twice", () => {
    const m = { pp: pp("2027-01-04", [], { bank: { balance: 1900 } }) }, now = new Date("2027-01-04T12:00:00").getTime();
    expect(paydayBuzz(m, now, "2027-01-04")).toEqual([expect.objectContaining({ id: "bill:pay:2027-01-08", at: new Date("2027-01-08T08:00:00").getTime(), title: "Payday · $1,977", body: "After bills, about $134 a day until Jan 22.", url: "/?open=money" })]);
    const on = { pp: pp("2027-01-08", [], { bank: { balance: 100 } }) };
    expect(paydayBuzz(on, new Date("2027-01-08T04:35:00").getTime(), "2027-01-08").map((x) => x.id)).toEqual(["bill:pay:2027-01-08"]);
    expect(paydayBuzz(on, new Date("2027-01-08T09:00:00").getTime(), "2027-01-08")).toEqual([]); // past 8, and the next is two weeks off
    expect(paydayBuzz(null, now, "2027-01-04")).toEqual([]);
  });
  it("a bill the bank can't cover yet says so; one after payday doesn't", () => {
    const due = [{ id: "rent", name: "Rent", amount: 1700, date: "2027-01-06", paid: false }, { id: "phone", name: "Phone", amount: 95, date: "2027-01-12", paid: false }], now = new Date("2027-01-04T06:00:00").getTime();
    const m = { pp: pp("2027-01-04", [], { bank: { balance: 1412 } }), bank: { balance: 1412, at: 0 } };
    const b = billBuzzes(due, now, "2027-01-04", m);
    expect(b.filter((x) => x.id.includes("rent")).map((x) => x.body)).toEqual(["The bank has $1,412. Bills through Wednesday are $1,700.", "On Monday the bank had $1,412. Bills through Wednesday are $1,700."]); // planned on Monday: by Wednesday that's an old balance, and it says so
    expect(b.filter((x) => x.id.includes("phone")).some((x) => /bank has/.test(x.body ?? ""))).toBe(false);
    expect(billBuzzes(due, now, "2027-01-04").some((x) => /bank has/.test(x.body ?? ""))).toBe(false); // Money off: as before
  });
  it("days the way he'd say them", () => { expect(["2027-01-04", "2027-01-05", "2027-01-08", "2027-01-15"].map((d) => dayWord(d, "2027-01-04"))).toEqual(["today", "tomorrow", "Friday", "Jan 15"]); });
});

const NAMES = ["Groceries", "Dining Out", "Fuel", "Coffee Shops", "Household Supplies", "Clothing", "Baby & Kids", "Entertainment", "Household Gas", "Mortgage / Rent"];
describe("asking in Talk", () => {
  it.each([
    ["how much do we have till payday?", "left"], ["how much money do we have left", "left"], ["what can we spend today?", "left"], ["how much can we spend this week", "left"], ["how are we doing on money?", "left"], ["how's the budget", "left"], ["are we good on money till payday", "left"], ["how much can I spend a day", "left"], ["how much do we have left", "left"], ["how much do I have to spend", "left"],
    ["when is payday?", "payday"], ["when do we get paid", "payday"], ["next paycheck", "payday"], ["how many days until payday", "payday"], ["what's in the bank?", "bank"], ["bank balance", "bank"], ["how much is in checking", "bank"],
  ] as [string, string][])("%s → %s", (said, q) => { expect(moneyQ(said, NAMES)).toEqual({ q }); });
  it.each([["how much do we have for groceries", "Groceries"], ["how much is left in dining out?", "Dining Out"], ["how much is left for eating out", "Dining Out"], ["groceries left?", "Groceries"], ["how much do we have left for gas", "Fuel"], ["what's left in coffee", "Coffee Shops"], ["how's the grocery budget", "Groceries"], ["how much is left for the baby", "Baby & Kids"]] as [string, string][])("%s → %s", (said, name) => { expect(moneyQ(said, NAMES)).toEqual({ q: "env", name }); });
  it.each([["how much have we spent on groceries this month?", "groceries"], ["what did we spend at Costco", "costco"], ["how much did we spend at home depot this month", "home depot"]] as [string, string][])("%s → spent", (said, what) => { expect(moneyQ(said, NAMES)).toEqual({ q: "spent", what }); });
  it.each(["what's left today", "how much time do I have left", "what's left to do", "how are we doing", "pay Seth back", "buy groceries", "how much paint is left", "how's the baby doing", "what's in the garage", "remind me on payday to call Dave", "how much salt is left for the walks", "money for Seth", "how much do I have left today"])("%s is not about the budget", (said) => {
    const q = moneyQ(said, NAMES); expect(q, JSON.stringify(q)).toBeNull();
  });
  it("names", () => { expect([envNamed("the grocery budget", NAMES), envNamed("rent", NAMES), envNamed("supplies", NAMES), envNamed("paint", NAMES)]).toEqual(["Groceries", "Mortgage / Rent", "Household Supplies", null]); });
  const now = (o: Partial<MoneyNow> = {}): MoneyNow => ({ day: "2026-12-28", rows: [{ key: "groceries", name: "Groceries", group: "food", order: 0, planned: 500, avail: 500, spent: 212.4, left: 287.6, bills: [], paid: false }, { key: "dining", name: "Dining Out", group: "food", order: 1, planned: 100, avail: 100, spent: 140, left: -40, bills: [], paid: false }], pp: pp("2026-12-28", [S("2026-12-25", 1976.52, "income")], { bank: { balance: 2100 } }), sorted: [{ date: "2026-12-26", amount: -152.36, cat: "groceries", name: "COSTCO WHSE #773" }, { date: "2026-12-20", amount: -41.2, cat: null, name: "Costco Whse" }], newest: "2026-12-27", hasBank: true, bank: { balance: 2100, at: 0 }, start: "2027-01", inc: inc([]), ...o }) as MoneyNow;
  it("answers short, in whole dollars", () => {
    expect(moneyAnswer({ q: "left" }, now())).toBe("$335 until Jan 8, after bills. That's about $30 a day.");
    expect(moneyAnswer({ q: "payday" }, now())).toBe("Jan 8, in 11 days. About $1,977.");
    expect(moneyAnswer({ q: "bank" }, now())).toBe("$2,100 in checking. $1,765 of bills still come out before Jan 8.");
    expect(moneyAnswer({ q: "env", name: "Groceries" }, now())).toBe("$288 left in Groceries this month, of $500.");
    expect(moneyAnswer({ q: "env", name: "Dining Out" }, now())).toBe("Dining Out is $40 over this month.");
    expect(moneyAnswer({ q: "spent", what: "costco" }, now())).toBe("$194 at Costco this month, 2 trips.");
    expect(moneyAnswer({ q: "spent", what: "groceries" }, now())).toBe("$212 on Groceries this month. $288 left.");
    expect(moneyAnswer({ q: "spent", what: "cabelas" }, now())).toBe("Nothing at Cabelas this month that I can see.");
    expect(moneyAnswer({ q: "env", name: "Groceries" }, now({ bank: null, newest: "2026-12-20" }))).toMatch(/The bank copy is from Dec 20, so this may be off\.$/);
  });
});

/* ---------- on the phone's own data ---------- */
const env = (key: string, name: string, group: string, order: number, o = {}) => ({ id: "env:" + key, kind: "envelope" as const, key, name, group, order, archived: false, updated_at: "x", ...o });
const row = (id: string, date: string, amount: number, merchant: string, o = {}) => ({ id, item_id: "i", account_id: "joint", date, month: date.slice(0, 7), amount, name: merchant, merchant, pending: false, hint: "", updated_at: "x", ...o });
beforeEach(async () => {
  TODAY = "2026-12-28";
  await Promise.all([db.budget.clear(), db.txns.clear(), db.money.clear(), db.bank.clear()]);
  await db.bank.put({ key: "status", data: { accounts: [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "", type: "depository", subtype: "checking", current: 2100, available: 2100, updated: Date.now() }], items: [{ item_id: "i", last_sync: Date.now() }] }, updated_at: "x" });
  await db.budget.bulkPut([env("groceries", "Groceries", "food", 0), env("dining", "Dining Out", "food", 1), env("internet", "Internet", "housing", 1), env("rent", "Rent", "housing", 0), env("ef", "Emergency Fund", "debtsave", 0), env("income", "Income", "income", 0),
    ...BILLS.filter((b) => b.id !== "Visa" && b.id !== "Phone").map(({ id, ...b }) => ({ ...b, id: "bill:" + id, kind: "bill" as const, updated_at: "x" })),
    { id: "label:winco", kind: "label" as const, key: "winco", categoryId: "groceries", updated_at: "x" }, { id: "prefs", kind: "prefs" as const, groups: [], updated_at: "x" }] as never);
  await db.txns.bulkPut([row("o1", "2026-11-10", -90, "Corner Cafe"), row("w9", "2026-11-12", -400, "WinCo"), row("w8", "2026-10-12", -420, "WinCo"), row("w7", "2026-09-12", -410, "WinCo"), row("pay", "2026-12-25", 1976.52, "Heart Payroll", { hint: "INCOME_WAGES" }), row("d1", "2026-12-20", -30, "Corner Cafe"), row("net", "2026-12-27", -65.4, "Ziply Fiber")] as never);
});
describe("a fresh start", () => {
  it("the last week of a month begins with the next one", () => { expect(["2026-12-24", "2026-12-23", "2027-01-03", "2027-02-21", "2027-02-20"].map(freshMonth)).toEqual(["2027-01", "2026-12", "2027-01", "2027-03", "2027-02"]); });
  it("writes January from his bills and usual spending; undo puts everything back", async () => {
    const undo = await startFresh("2027-01");
    const plan = await db.budget.get("plan:2027-01");
    expect(plan?.amounts).toMatchObject({ rent: 1700, internet: 65 }); expect((plan!.amounts!.groceries)).toBeGreaterThanOrEqual(400);
    expect((await db.budget.get("prefs"))?.start).toBe("2027-01");
    expect(Object.values(plan!.amounts!).reduce((a, b) => a + b, 0)).toBeCloseTo(1976.52 * 3, 0); // three paychecks, every dollar with a job
    await undo(); expect((await db.budget.get("prefs"))?.start).toBeUndefined(); expect((await db.budget.get("plan:2027-01"))?.deleted_at).toBeTruthy();
  });
  it("a plan he set himself is left alone", async () => {
    await db.budget.put({ id: "plan:2027-01", kind: "plan", month: "2027-01", amounts: { groceries: 555 }, carry: {}, updated_at: "x" } as never);
    await startFresh("2027-01"); expect((await db.budget.get("plan:2027-01"))?.amounts).toEqual({ groceries: 555 });
  });
});
describe("tonight", () => {
  it("before January: only the one that looks like a bill; older ones never ask", async () => {
    await startFresh("2027-01");
    const t = (await tonight("2026-12-28"))!; expect(t.queue.map((x) => [x.id, x.bill])).toEqual([["net", "internet"]]);
    await sortPurchase(t.queue[0], "internet"); expect((await tonight("2026-12-28"))!.queue).toEqual([]);
    expect((await moneyNow("2026-12-28"))!.pp!.toCome).toBe(1700); // and the bill is paid now
  });
  it("in January: what the rules couldn't place, newest first, and what placed itself", async () => {
    await startFresh("2027-01"); TODAY = "2027-01-05"; await sortPurchase({ id: "net", merchant: "Ziply Fiber", name: "" }, "internet");
    await db.txns.bulkPut([row("a", "2027-01-04", -23, "Corner Cafe"), row("b", "2027-01-05", -12, "Bobs Tacos"), row("c", "2027-01-05", -88, "WinCo"), row("z", "2027-01-05", -9, "x", { account_id: "biz" })] as never);
    await refreshNestMoney(); const t = (await tonight("2027-01-05"))!;
    expect(t.queue.map((x) => x.id)).toEqual(["b", "a"]); expect(t.placed.map((x) => x.id)).toEqual(["c"]);
  });
  it("a bill whose payment is in the bank but not placed isn't called late", async () => {
    const b = (await dueBills("2027-01-04", 9, 10)); expect(b.find((x) => x.id === "Internet")).toMatchObject({ paid: true, looks: true }); expect(b.find((x) => x.id === "Rent")).toMatchObject({ paid: false });
  });
  it("no budget on this phone: nothing", async () => { await db.budget.clear(); expect(await tonight("2026-12-28")).toBeNull(); expect(await moneyNow("2026-12-28")).toBeNull(); });
  it("the likely envelope first: a bill it matches, then the bank's word for it, then what he uses most; never income for a purchase", () => {
    const v = { envelopes: [env("rent", "Rent", "housing", 0), env("groceries", "Groceries", "food", 0), env("fuel", "Fuel", "transport", 0), env("income", "Income", "income", 0), env("internet", "Internet", "housing", 1)] as never, groups: [], purchases: Array.from({ length: 40 }, () => ({ cat: "groceries" })), mixed: {} };
    const p = (o = {}) => ({ amount: -20, hint: "", merchant: "Shop", name: "", cat: null, ...o });
    expect(likely(p(), v, 3).top[0].key).toBe("groceries"); expect(likely(p({ hint: "TRANSPORTATION_OTHER" }), v, 3).top[0].key).toBe("fuel"); expect(likely(p({ bill: "internet" }), v, 3).top[0].key).toBe("internet"); expect(likely(p({ merchant: "Chevron 0091" }), v, 3).top[0].key).toBe("fuel");
    expect(likely(p(), v, 9).top.map((e) => e.key)).not.toContain("income"); expect(likely(p({ amount: 50 }), v, 3).top[0].key).toBe("income");
  });
});
