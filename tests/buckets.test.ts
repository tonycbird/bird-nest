import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { db, type BudgetRow } from "../src/lib/db";
import { carrySorts, hideBucket, moneyNow, refreshNestMoney, saveBucket, setPlanAmount, sortPurchase, SKIP, splitPurchase, startFresh, tonight, usePlan, wholeOf } from "../src/lib/budget";
import { fromRows, sortAll } from "../src/lib/budget-rows";
import { budgetMonth, carryInto, keepOf, makeCtx, partsOf, payPeriod, placeAll, planOf, suggestPlan, type Bill, type Envelope } from "../src/lib/money-core.js";
import { envNamed, moneyQ, tillMath } from "../src/lib/money-words";
import { cutUp } from "../src/ui/SortCard";

/* Dec 31: "My wife is ready to attempt budgeting." Buckets he can add, rename, move and put away; one purchase in several
   buckets; leftovers that wait for next month; and his own numbers, his again next month. */

let NOW = "2027-01-14";
vi.mock("../src/lib/time", async (orig) => ({ ...(await orig<typeof import("../src/lib/time")>()), today: () => NOW }));

const E = (key: string, name: string, group: string, order = 0, o: Partial<Envelope> = {}): Envelope => ({ key, name, group, order, archived: false, ...o });
const S = (date: string, amount: number, cat: string | null, id = date + amount) => ({ id, date, amount, cat, hint: "", month: date.slice(0, 7) });
const T = (id: string, amount: number, date: string, o: Record<string, unknown> = {}) => ({ id, item_id: "i", account_id: "joint", date, month: date.slice(0, 7), amount, name: "", merchant: "", pending: false, hint: "", updated_at: "x", ...o });

describe("one purchase, several buckets", () => {
  test("the parts always come to the purchase, to the cent", () => {
    const P = [{ cat: "groceries", amount: 52.1 }, { cat: "household", amount: 32.1 }];
    expect(partsOf(-84.2, P)).toEqual(P);
    expect(partsOf(-90, P)).toEqual([{ cat: "groceries", amount: 52.1 }, { cat: "household", amount: 37.9 }]); // it posted higher: the last takes it
    const less = partsOf(-40, P); // it posted at less than the first part: each gives its share
    expect(less.map((p) => p.cat)).toEqual(["groceries", "household"]); expect(less.reduce((a, p) => a + p.amount, 0)).toBeCloseTo(40, 6); expect(less[0].amount).toBeGreaterThan(less[1].amount);
    expect(partsOf(84.2, P).reduce((a, p) => a + p.amount, 0)).toBeCloseTo(84.2, 6); // a refund splits too
    for (const total of [0.03, 1, 9.99, 33.33, 100.01, 2184.37]) for (const p of [[1, 1, 1], [0.01, 5, 9], [33.33, 33.33, 33.34], [1000, 0.01, 2]]) {
      const got = partsOf(-total, p.map((amount, i) => ({ cat: "c" + i, amount })));
      expect(Math.round(got.reduce((a, x) => a + x.amount, 0) * 100), `${total} ${p}`).toBe(Math.round(total * 100)); expect(got.every((x) => x.amount > 0)).toBe(true);
    }
  });
  test("one bucket isn't a split, and nonsense isn't either", () => {
    expect(partsOf(-20, [{ cat: "a", amount: 20 }])).toEqual([]); expect(partsOf(-20, null)).toEqual([]); expect(partsOf(0, [{ cat: "a", amount: 1 }, { cat: "b", amount: 1 }])).toEqual([]);
    expect(partsOf(-20, [{ cat: "a", amount: 20 }, { cat: "", amount: 5 }, { cat: "b", amount: NaN }])).toEqual([]);
  });
  test("a split purchase is a line per part, and each knows the whole", () => {
    const env = [E("groceries", "Groceries", "food"), E("household", "Household", "personal")];
    const ctx = makeCtx({ envelopes: env, splits: new Map([["w", [{ cat: "groceries", amount: 60 }, { cat: "household", amount: 24.2 }]]]) });
    const out = placeAll([T("w", -84.2, "2027-01-10", { merchant: "Walmart" }), T("x", -5, "2027-01-10")] as never[], ctx) as never as { id: string; txn?: string; of?: number; cat: string | null; amount: number }[];
    expect(out.map((x) => [x.id, x.txn, x.of, x.cat, x.amount])).toEqual([["w#1", "w", -84.2, "groceries", -60], ["w#2", "w", -84.2, "household", -24.2], ["x", undefined, undefined, null, -5]]);
    const bm = budgetMonth({ envelopes: env, bills: [] }, "2027-01", "2027-01-14", out as never, { amounts: { groceries: 500, household: 100 } });
    expect(bm.rows.map((r) => [r.key, r.spent, r.left])).toEqual([["groceries", 60, 440], ["household", 24.2, 75.8]]); expect(bm.toSort).toBe(1);
    expect(wholeOf(out[1] as never)).toMatchObject({ id: "w", amount: -84.2, cat: null });
  });
});

describe("splitting it on the card", () => {
  const R = (...x: [string, string][]) => x.map(([cat, amt]) => ({ cat, amt }));
  test("the last one takes the rest until he types it; then the one he touched longest ago does", () => {
    expect(cutUp(84.2, R(["a", ""]), [])).toMatchObject({ auto: "a", rest: 84.2, ready: false });
    expect(cutUp(84.2, R(["a", ""], ["b", ""]), [])).toMatchObject({ auto: "b", blank: "a", ready: false });
    expect(cutUp(84.2, R(["a", "60"], ["b", ""]), ["a"])).toMatchObject({ auto: "b", rest: 24.2, ready: true, of: { a: 60, b: 24.2 } });
    expect(cutUp(84.2, R(["a", "60"], ["b", "30"]), ["a", "b"])).toMatchObject({ auto: "a", rest: 54.2, of: { a: 54.2, b: 30 } });
    expect(cutUp(84.2, R(["a", "60"], ["b", ""], ["c", ""]), ["a"])).toMatchObject({ auto: "c", blank: "b", ready: false });
  });
  test("never more than the purchase, and never on a typo", () => {
    expect(cutUp(84.2, R(["a", "90"], ["b", ""]), ["a"])).toMatchObject({ rest: -5.8, ready: false }); expect(cutUp(84.2, R(["a", "84.20"], ["b", ""]), ["a"])).toMatchObject({ rest: 0, ready: false });
    expect(cutUp(84.2, R(["a", "sixty"], ["b", ""]), ["a"])).toMatchObject({ blank: "a", ready: false }); expect(cutUp(84.2, R(["a", "$1,0"], ["b", ""]), ["a"]).of.a).toBe(10);
    expect(cutUp(0.3, R(["a", "0.1"], ["b", ""]), ["a"]).rest).toBe(0.2); expect(cutUp(50, [], [])).toMatchObject({ auto: null, ready: false });
  });
});

describe("his word for it", () => {
  test("bucket, envelope or budget: the same thing in Talk", () => {
    const N = ["Groceries", "Dining Out", "Fuel"]; for (const w of ["bucket", "envelope", "budget"]) { expect(envNamed(`the grocery ${w}`, N)).toBe("Groceries"); expect(moneyQ(`how's the dining ${w} looking?`, N)).toEqual({ q: "env", name: "Dining Out" }); }
    expect(moneyQ("what's left in the grocery bucket", N)).toEqual({ q: "env", name: "Groceries" });
  });
});

describe("leftovers wait for next month", () => {
  const env = [E("groceries", "Groceries", "food"), E("car", "Car repairs", "transport", 0, { rollover: true }), E("ins", "Car insurance", "insurance", 0, { rollover: true }), E("emergency", "Emergency Fund", "debtsave")];
  const plans = [{ month: "2027-01", amounts: { groceries: 600, car: 80, ins: 100 } }, { month: "2027-02", amounts: { groceries: 600, car: 80, ins: 100 } }];
  const d = { envelopes: env, bills: [] as Bill[], plans, start: "2027-01" };
  test("only in a bucket that keeps them, and only since the fresh start", () => {
    const sorted = [S("2026-12-20", -500, "car"), S("2027-01-09", -30, "car"), S("2027-01-09", -200, "groceries")];
    expect(carryInto(d, "2027-01", sorted)).toEqual({});
    expect(carryInto(d, "2027-02", sorted)).toEqual({ car: 50, ins: 100 });
    expect(carryInto(d, "2027-03", sorted)).toEqual({ car: 130, ins: 200 });
    expect(carryInto({ ...d, start: null }, "2027-03", sorted)).toEqual({});
  });
  test("a month that went over starts the next one clean; a refund goes back in", () => {
    expect(carryInto(d, "2027-02", [S("2027-01-09", -300, "car")])).toEqual({ ins: 100 });
    expect(carryInto(d, "2027-03", [S("2027-01-09", -300, "car")])).toEqual({ car: 80, ins: 200 });
    expect(carryInto(d, "2027-02", [S("2027-01-09", -30, "car"), S("2027-01-20", 12.5, "car")]).car).toBe(62.5);
  });
  test("a purchase that lands late, or moves, sets it right (nothing is saved)", () => {
    const before = carryInto(d, "2027-02", [S("2027-01-09", -30, "car")]).car, after = carryInto(d, "2027-02", [S("2027-01-09", -30, "car"), S("2027-01-31", -20, "car")]).car;
    expect([before, after]).toEqual([50, 30]);
  });
  test("the month shows it: planned, plus what waited", () => {
    const sorted = [S("2027-01-09", -30, "car"), S("2027-02-03", -100, "car")], plan = planOf("2027-02", d, "2027-02-10", sorted);
    expect(plan).toMatchObject({ amounts: { car: 80 }, carry: { car: 50, ins: 100 }, base: {} });
    const bm = budgetMonth(d, "2027-02", "2027-02-10", sorted, plan), car = bm.rows.find((r) => r.key === "car")!;
    expect([car.planned, car.avail, car.spent, car.left]).toEqual([80, 130, 100, 30]); expect(keepOf(bm, env)).toEqual([{ cat: "car", carry: 50, left: 30 }, { cat: "ins", carry: 100, left: 200 }]);
  });
  const INS: Bill = { id: "i", type: "expense", name: "Car insurance", amount: 600, dueDay: 20, cadence: "yearly", dueMonth: 6, anchorDate: "", categoryId: "ins" };
  test("a yearly bill he's been saving for only asks for the rest", () => {
    const months = ["2027-01", "2027-02", "2027-03", "2027-04", "2027-05"].map((month) => ({ month, amounts: { ins: 100 }, mine: { ins: 100 } }));
    const dd = { ...d, bills: [INS], plans: months };
    expect(suggestPlan(dd, "2027-06", "2027-06-01", []).amounts.ins).toBe(100);
    expect(suggestPlan(dd, "2027-06", "2027-06-21", [S("2027-06-20", -600, "ins")]).amounts.ins).toBe(100); // paid: still just the rest
    expect(suggestPlan({ ...dd, envelopes: env.map((e) => ({ ...e, rollover: false })) }, "2027-06", "2027-06-01", []).amounts.ins).toBe(600);
    const july = suggestPlan({ ...dd, plans: [...months, { month: "2027-06", amounts: { ins: 100 }, mine: { ins: 100 } }] }, "2027-07", "2027-07-01", [S("2027-06-20", -600, "ins")]);
    expect([july.amounts.ins, july.why.ins]).toEqual([100, "yours"]); // and he goes on saving
  });
  test("it's in the bank, and it isn't this check's to spend", () => {
    const PAY: Bill = { id: "p", type: "income", name: "Pay", amount: 2000, dueDay: 0, cadence: "biweekly", dueMonth: null, anchorDate: "2027-01-08", categoryId: "" };
    const run = (o: { keep?: { cat: string; carry: number; left: number }[]; bills?: Bill[]; bank?: number | null }) => payPeriod({ bills: [PAY, ...(o.bills ?? [])], bank: o.bank === null ? null : { balance: o.bank ?? 1500 }, keep: o.keep }, "2027-02-10", [], () => false)!;
    expect(run({}).live).toBe(1500);
    const w = run({ keep: [{ cat: "car", carry: 50, left: 130 }] }); expect([w.live, w.aside]).toEqual([1450, 50]);
    expect(run({ keep: [{ cat: "car", carry: 50, left: 30 }] }).aside).toBe(30); // he's used some of it
    expect(run({ keep: [{ cat: "car", carry: 50, left: -10 }] }).aside).toBe(0);
    // Its own bill, still to come in this stretch: counted once, not twice.
    const feb = { ...INS, dueMonth: 2, dueDay: 15 }, here = run({ keep: [{ cat: "ins", carry: 500, left: 600 }], bills: [feb] });
    expect([here.toCome, here.aside, here.live]).toEqual([600, 0, 900]);
    // In the next stretch: what waits pays it, so the next check isn't short.
    const next = { ...INS, dueMonth: 2, dueDay: 25, amount: 2300 }, bare = run({ bills: [next] }), helped = run({ keep: [{ cat: "ins", carry: 500, left: 600 }], bills: [next] });
    expect([bare.hold, bare.live]).toEqual([300, 1200]); expect([helped.hold, helped.aside, helped.live, helped.next.left]).toEqual([0, 500, 1000, 200]);
    expect(tillMath(w).map((x) => [x.label, x.amount])).toEqual([["In the bank", 1500], ["Waiting in buckets", -50]]);
    for (const p of [w, here, bare, helped]) expect(Math.round(tillMath(p).reduce((a, x) => a + x.amount, 0) * 100), "the lines add up to the number").toBe(Math.round(p.live * 100));
    expect(run({ keep: [{ cat: "car", carry: 50, left: 130 }], bank: null }).aside).toBe(0); // no balance: the check's own math never had it
  });
});

describe("his numbers are his again next month", () => {
  const env = [E("groceries", "Groceries", "food"), E("dining", "Dining Out", "food", 1), E("net", "Internet", "housing"), E("emergency", "Emergency Fund", "debtsave")];
  const PAY: Bill = { id: "p", type: "income", name: "Pay", amount: 1000, dueDay: 0, cadence: "biweekly", dueMonth: null, anchorDate: "2027-01-08", categoryId: "" };
  const NET: Bill = { id: "n", type: "expense", name: "Internet", amount: 65, dueDay: 28, cadence: "monthly", dueMonth: null, anchorDate: "", categoryId: "net" };
  const usual = ["2026-11", "2026-12", "2027-01"].flatMap((m) => [S(m + "-05", -700, "groceries"), S(m + "-06", -200, "dining")]);
  const d = { envelopes: env, bills: [PAY, NET], start: "2027-01", plans: [{ month: "2027-01", amounts: { groceries: 600, dining: 100, net: 80, emergency: 1500 }, mine: { groceries: 600, emergency: 1500, net: 80 } }] };
  test("what he set comes back; what he didn't is worked out; January's extra isn't February's", () => {
    const f = suggestPlan(d, "2027-02", "2027-02-01", usual);
    expect([f.amounts.groceries, f.why.groceries]).toEqual([600, "yours"]); expect([f.amounts.dining, f.why.dining]).toEqual([200, "usual"]); expect([f.amounts.net, f.why.net]).toEqual([80, "yours"]);
    expect(f.why.emergency).toBe("extra"); expect(f.amounts.emergency).toBe(2000 - 600 - 200 - 80); expect(f.mine).toEqual({ groceries: 600, emergency: 1500, net: 80 });
  });
  test("a bill that went up still gets what it costs", () => {
    const f = suggestPlan({ ...d, bills: [PAY, { ...NET, amount: 95 }] }, "2027-02", "2027-02-01", usual); expect([f.amounts.net, f.why.net]).toEqual([95, "bill"]);
  });
  test("when a month comes up short his own numbers aren't trimmed", () => {
    const f = suggestPlan({ ...d, bills: [{ ...PAY, amount: 400 }, NET] }, "2027-02", "2027-02-01", usual);
    expect(f.amounts.groceries).toBe(600); expect(f.why.dining).toBe("trim"); expect(f.over).toBeGreaterThan(0);
  });
  test("before a fresh start nothing changes", () => { expect(suggestPlan({ ...d, start: null }, "2027-02", "2027-02-01", usual).why.groceries).toBe("usual"); });
});

/* ---------- on the phone ---------- */
const accounts = [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "1", type: "depository", subtype: "checking", current: 2000, available: 2000, updated: Date.now() }];
const row = (r: Partial<BudgetRow> & Pick<BudgetRow, "id" | "kind">): BudgetRow => ({ updated_at: "2027-01-01T00:00:00Z", ...r });
async function seed() {
  await Promise.all([db.budget.clear(), db.txns.clear(), db.money.clear(), db.bank.clear()]);
  await db.bank.put({ key: "status", data: { accounts, items: [{ item_id: "i", last_sync: Date.now() }] }, updated_at: "x" });
  await db.budget.bulkPut([
    ...[["groceries", "Groceries", "food", 0], ["dining", "Dining Out", "food", 1], ["household", "Household", "personal", 0], ["net", "Internet", "housing", 0], ["income", "Income", "income", 0]].map(([key, name, group, order]) => row({ id: "env:" + key, kind: "envelope", key: key as string, name: name as string, group: group as string, order: order as number, archived: false })),
    row({ id: "env:camping", kind: "envelope", key: "camping", name: "Camping", group: "fun", order: 0, archived: true }),
    row({ id: "bill:net", kind: "bill", type: "expense", name: "Internet", amount: 65, dueDay: 28, cadence: "monthly", dueMonth: null, anchorDate: "", categoryId: "net" }),
    row({ id: "bill:pay", kind: "bill", type: "income", name: "Pay", amount: 1500, dueDay: 0, cadence: "biweekly", dueMonth: null, anchorDate: "2027-01-08", categoryId: "" }),
    row({ id: "label:pizza place", kind: "label", key: "pizza place", categoryId: "dining" }),
    row({ id: "plan:2027-01", kind: "plan", month: "2027-01", amounts: { groceries: 600, dining: 100, household: 80, net: 65 }, carry: {} }),
    row({ id: "prefs", kind: "prefs", start: "2027-01", groups: [{ id: "income", name: "Income", isIncome: true }] }),
  ]);
  await db.txns.bulkPut([T("w", -84.2, "2027-01-10", { merchant: "Walmart" }), T("pz", -23, "2027-01-11", { merchant: "Pizza Place" }), T("old", -40, "2026-12-11", { merchant: "Pizza Place" })] as never[]);
  await refreshNestMoney(NOW);
}
const month = async (m = "2027-01") => { const d = fromRows(await db.budget.toArray(), { accounts, items: [] } as never), { ctx, sorted } = sortAll(d, await db.txns.toArray()), dd = { ...d, income: ctx.income }; return budgetMonth(dd, m, NOW, sorted, planOf(m, dd, NOW, sorted)); };
const of = (bm: Awaited<ReturnType<typeof month>>, key: string) => { const r = bm.rows.find((x) => x.key === key); return r ? [r.name, r.planned, r.spent, r.left] : null; };

describe("on the phone", () => {
  beforeEach(async () => { NOW = "2027-01-14"; await seed(); });
  test("split, then undo, then one bucket after all", async () => {
    const undo = await splitPurchase({ id: "w" }, [{ cat: "groceries", amount: 60 }, { cat: "household", amount: 24.2 }]);
    expect(of(await month(), "groceries")).toEqual(["Groceries", 600, 60, 540]); expect(of(await month(), "household")).toEqual(["Household", 80, 24.2, 55.8]);
    expect((await db.budget.get("sort:w"))?.categoryId, "an older Perch counts it in the biggest").toBe("groceries");
    expect((await db.money.get("summary"))!.data.left.spent).toBe(107.2);
    await undo(); expect((await month()).toSort).toBe(1); expect(of(await month(), "groceries")![2]).toBe(0);
    await splitPurchase({ id: "w" }, [{ cat: "groceries", amount: 60 }, { cat: "household", amount: 24.2 }]);
    await sortPurchase({ id: "w", merchant: "Walmart", name: "" }, "household", false);
    expect(of(await month(), "household")![2]).toBe(84.2); expect(of(await month(), "groceries")![2]).toBe(0);
  });
  test("a split pending purchase keeps its split when it posts, tip and all", async () => {
    await db.txns.put(T("pend", -50, "2027-01-13", { merchant: "Diner", pending: true }) as never);
    await splitPurchase({ id: "pend" }, [{ cat: "dining", amount: 30 }, { cat: "household", amount: 20 }]);
    await db.txns.delete("pend"); await db.txns.put(T("post", -58, "2027-01-13", { merchant: "Diner" }) as never); await carrySorts([["post", "pend"]]);
    expect(of(await month(), "dining")![2]).toBe(23 + 30); expect(of(await month(), "household")![2]).toBe(28);
  });
  test("tonight shows the parts, and never asks about them again", async () => {
    NOW = "2027-01-11"; await splitPurchase({ id: "w" }, [{ cat: "groceries", amount: 60 }, { cat: SKIP, amount: 24.2 }]);
    const n = (await tonight(NOW))!; expect(n.queue).toEqual([]); expect(n.placed.map((x) => [x.id, x.cat])).toEqual([["pz", "dining"], ["w#1", "groceries"]]);
  });
  test("a new bucket: at the end of its shelf, with what it gets, and undo takes it away", async () => {
    const { key, undo } = await saveBucket({ name: "  Dog  stuff ", group: "personal", amount: 45, month: "2027-01", rollover: true });
    expect(key).toBe("dog-stuff"); expect(await db.budget.get("env:dog-stuff")).toMatchObject({ name: "Dog stuff", group: "personal", order: 1, rollover: true, archived: false });
    expect(of(await month(), key)).toEqual(["Dog stuff", 45, 0, 45]); expect((await db.budget.get("plan:2027-01"))?.mine).toEqual({ "dog-stuff": 45 });
    await undo(); expect(of(await month(), key)).toBeNull(); expect((await db.budget.get("plan:2027-01"))?.amounts).toEqual({ groceries: 600, dining: 100, household: 80, net: 65 });
  });
  test("rename and move: the past comes along", async () => {
    const { undo } = await saveBucket({ key: "dining", name: "Eating out", group: "fun" });
    expect(of(await month(), "dining")).toEqual(["Eating out", 100, 23, 77]); expect((await db.budget.get("env:dining"))?.group).toBe("fun");
    await undo(); expect(of(await month(), "dining")![0]).toBe("Dining Out");
  });
  test("a name he has already is that one; a name he put away brings it back", async () => {
    expect((await saveBucket({ name: "groceries", group: "fun" })).key).toBe("groceries"); expect((await db.budget.get("env:groceries"))?.group).toBe("food");
    await saveBucket({ key: "dining", name: "Groceries", group: "food" }); expect((await db.budget.get("env:dining"))?.name).toBe("Dining Out"); // never two of a name
    expect((await saveBucket({ name: "camping", group: "fun" })).key).toBe("camping"); expect(await db.budget.get("env:camping")).toMatchObject({ archived: false });
    const n = (await db.budget.where("kind").equals("envelope").count()); expect(n).toBe(6);
  });
  test("two that would share a key don't", async () => {
    await saveBucket({ name: "Kids", group: "personal" }); await saveBucket({ key: "kids", name: "Baby", group: "personal" });
    expect((await saveBucket({ name: "Kids", group: "personal" })).key).toBe("kids-2"); expect((await saveBucket({ name: "!!!", group: "personal" })).key).toBe("bucket");
  });
  test("put one away: its money goes back, its purchases stay counted, its store asks again", async () => {
    const undo = (await hideBucket("dining"))!; const bm = await month();
    expect(of(bm, "dining")).toEqual(["Dining Out", 23, 23, 0]); expect(bm.planned).toBe(600 + 23 + 80 + 65); expect(bm.toSort, "only Walmart").toBe(1);
    await db.txns.put(T("pz2", -19, "2027-01-13", { merchant: "Pizza Place" }) as never); expect((await month()).toSort, "the next one asks").toBe(2);
    expect(await db.budget.get("sort:old"), "last year stays as it was").toBeUndefined();
    await undo(); expect(of(await month(), "dining")).toEqual(["Dining Out", 100, 42, 58]);
  });
  test("not while a bill is paid from it", async () => { expect(await hideBucket("net")).toBeNull(); expect((await db.budget.get("env:net"))?.archived).toBe(false); });
  test("February starts on his numbers, with what waited, and changing one never counts it twice", async () => {
    await saveBucket({ key: "household", name: "Household", group: "personal", rollover: true }); await setPlanAmount("2027-01", "groceries", 550);
    await sortPurchase({ id: "w", merchant: "Walmart", name: "" }, "groceries", false);
    NOW = "2027-02-01"; await refreshNestMoney(NOW);
    expect(await db.budget.get("plan:2027-02")).toMatchObject({ from: "suggested", mine: { groceries: 550 }, amounts: { groceries: 550, net: 65 } });
    expect((await month("2027-02")).rows.find((r) => r.key === "household")).toMatchObject({ planned: 0, avail: 80, left: 80 });
    await setPlanAmount("2027-02", "household", 40); await setPlanAmount("2027-02", "household", 30); await usePlan("2027-02", { household: 25 });
    expect((await month("2027-02")).rows.find((r) => r.key === "household")).toMatchObject({ planned: 25, avail: 105, left: 105 });
    const m = (await moneyNow(NOW))!; expect(m.pp!.aside).toBe(80); expect(m.pp!.live, "less January's internet, not seen paid").toBe(2000 - 65 - 80);
  });
  test("a fresh start for a month he hasn't planned still works", async () => {
    await db.budget.delete("plan:2027-01"); await db.budget.put(row({ id: "prefs", kind: "prefs" })); const undo = await startFresh("2027-01");
    expect((await db.budget.get("prefs"))?.start).toBe("2027-01"); expect((await db.budget.get("plan:2027-01"))?.amounts?.net).toBe(65); await undo(); expect((await db.budget.get("prefs"))?.start).toBeUndefined();
  });
});
