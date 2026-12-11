import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { affordAnswer, affordQ, amountsIn, bareAmount, kindOf, typicalOf, type MoneyView } from "../src/lib/afford";
import { understand } from "../src/lib/talk-words";
import { db } from "../src/lib/db";
import { importSetup } from "../src/lib/budget";
import { clearThread, say } from "../src/lib/talk";
import type { Setup } from "../src/lib/money-core.js";

describe("what counts as a budget question", () => {
  it("reads his questions", () => {
    expect(affordQ("Can we eat out tonight?")).toEqual({ what: "eat out", amount: null, kind: "dining" });
    expect(affordQ("Can we afford these hockey tickets + adventure?")).toEqual({ what: "hockey tickets and adventure", amount: null, kind: "fun" });
    expect(affordQ("can we afford $140 hockey tickets + $60 for the adventure")).toMatchObject({ amount: 200, kind: "fun" });
    expect(affordQ("can we spend $40 on pizza tonight")).toMatchObject({ amount: 40, kind: "dining" });
    expect(affordQ("Is $85 in the budget for new boots?")).toMatchObject({ amount: 85, kind: "clothes" });
    expect(affordQ("could I grab coffee")).toMatchObject({ kind: "coffee" });
    expect(affordQ("can we buy a new lamp for 30 bucks")).toMatchObject({ amount: 30, kind: "household" });
    expect(affordQ("can you move study to 8")).toBeNull();
    expect(affordQ("can we go to the park tonight")).toBeNull();
    expect(understand("Can we eat out tonight?", { today: "2026-12-11" })).toMatchObject({ k: "afford" });
    expect(understand("Call Dave tomorrow", { today: "2026-12-11" })).toMatchObject({ k: "task" });
    expect(amountsIn("$1,250.50 and 20 bucks")).toBe(1270.5);
    expect([bareAmount("about $140"), bareAmount("140"), bareAmount("$85 all in"), bareAmount("140 tickets")]).toEqual([140, 140, 85, null]);
    expect(kindOf("dinner at the lake")).toBe("dining");
  });
});

const rows = [
  { key: "dining-out", name: "Dining Out", group: "food", left: 82, avail: 150, spent: 68 },
  { key: "entertainment", name: "Entertainment", group: "fun", left: 40, avail: 60, spent: 20 },
  { key: "groceries", name: "Groceries", group: "food", left: 300, avail: 500, spent: 200 },
];
const v = (o: Partial<MoneyView> = {}): MoneyView => ({ day: "2026-12-11", rows, pp: { left: 310, end: "2026-12-17", next: { start: "2026-12-18", left: 420 } }, typical: 45, late: [], newest: "2026-12-10", ...o });

describe("the answer, in words and numbers", () => {
  it("eat out: his usual fits the envelope and the paycheck", () => {
    const a = affordAnswer({ what: "eat out", amount: null, kind: "dining" }, v());
    expect(a.verdict).toBe("yes");
    expect(a.text).toBe("Your usual is about $45. Yes. Dining Out has $82 left this month; $37 after this. $265 stays free until payday Fri Dec 18.");
  });
  it("tickets with no price: asks how much, with what's there", () => {
    const a = affordAnswer({ what: "hockey tickets and adventure", amount: null, kind: "fun" }, v());
    expect(a.verdict).toBe("ask");
    expect(a.text).toBe("How much are the hockey tickets and adventure, all in? Entertainment has $40 left this month. $310 is free until payday Fri Dec 18, after bills.");
  });
  it("over the envelope, inside the paycheck: tight", () => {
    const a = affordAnswer({ what: "hockey tickets", amount: 140, kind: "fun" }, v());
    expect(a.verdict).toBe("tight");
    expect(a.text).toBe("It fits this paycheck, not the Entertainment envelope ($40 left there). You'd still have $170 free until payday Fri Dec 18.");
  });
  it("over the paycheck: not now, and whether the next one fits", () => {
    const a = affordAnswer({ what: "hockey tickets and adventure", amount: 400, kind: "fun" }, v());
    expect(a.verdict).toBe("no");
    expect(a.text).toBe("Not this paycheck. $310 is all that's free until payday Fri Dec 18, after bills. Hockey tickets and adventure are $400. It fits the next paycheck (Fri Dec 18), with about $20 to spare.");
  });
  it("mentions a late bill, and an old bank copy", () => {
    const a = affordAnswer({ what: "eat out", amount: 30, kind: "dining" }, v({ late: [{ name: "Chase Card", amount: 85 }], newest: "2026-10-09" }));
    expect(a.text).toContain("One thing first: Chase Card ($85) is still unpaid.");
    expect(a.text).toContain("The bank copy is from Oct 9, so this may be off.");
  });
  it("no budget on the phone: says so", () => {
    expect(affordAnswer({ what: "eat out", amount: 30, kind: "dining" }, null).verdict).toBe("none");
  });
  it("his usual is the middle of his last few, to the nearest $5", () => {
    const t = (amount: number, date = "2026-12-01") => ({ date, amount, cat: "dining-out" });
    expect(typicalOf("dining-out", [t(-38), t(-52), t(-44.5), t(-12), t(-200, "2026-08-01")], "2026-12-11")).toBe(45);
    expect(typicalOf("dining-out", [t(-38)], "2026-12-11")).toBeNull();
  });
});

describe("in Talk, on a real-shaped budget", () => {
  const setup: Setup = {
    v: 1, from: "bird-budgeting", made: "2026-12-01T18:00:00Z",
    envelopes: [
      { key: "dining-out", name: "Dining Out", group: "food", order: 1, archived: false },
      { key: "entertainment", name: "Entertainment", group: "fun", order: 0, archived: false },
      { key: "mortgage-rent", name: "Mortgage / Rent", group: "housing", order: 0, archived: false },
      { key: "income", name: "Income", group: "income", order: 26, archived: false },
    ],
    groups: [{ id: "income", name: "Income", isIncome: true } as never],
    plans: [{ month: "2026-12", amounts: { "dining-out": 150, entertainment: 60, "mortgage-rent": 1400 } }],
    bills: [
      { id: "rent", type: "expense", name: "Rent", amount: 1400, dueDay: 1, cadence: "", dueMonth: null, anchorDate: "", categoryId: "mortgage-rent" },
      { id: "pay", type: "income", name: "Paycheck", amount: 1976.52, dueDay: 0, cadence: "biweekly", dueMonth: null, anchorDate: "2026-12-04", categoryId: "income" },
    ],
    labels: [{ key: "chipotle", categoryId: "dining-out" }],
  };
  const t = (id: string, amount: number, date: string, name = "") => ({ id, item_id: "i", account_id: "joint", date, month: date.slice(0, 7), amount, name, merchant: name, pending: false, hint: "" });
  beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-11T18:15:00Z")); });
  afterAll(() => { vi.useRealTimers(); });
  beforeEach(async () => {
    await db.delete(); await db.open(); clearThread();
    await db.bank.put({ key: "status", data: { accounts: [{ account_id: "joint", item_id: "i", name: "Joint Checking", mask: "9123", type: "depository", subtype: "checking", current: 900, available: 900, updated: 0 }], items: [{ item_id: "i" }] }, updated_at: "x" });
    await importSetup(setup);
    await db.txns.bulkPut([t("p1", 1976.52, "2026-12-04", "Payroll"), t("d1", -42, "2026-12-05", "Chipotle"), t("d2", -38, "2026-11-20", "Chipotle"), t("d3", -51, "2026-11-08", "Chipotle")] as never);
  });
  it("can we eat out tonight → a yes with the numbers", async () => {
    const r = await say("Can we eat out tonight?");
    expect(r.intent.k).toBe("afford");
    expect(r.reply.text).toMatch(/^Your usual is about \$\d+\. Yes\. Dining Out has \$108 left this month/);
    expect(r.reply.text).toMatch(/\$1,895 stays free until payday Fri Dec 18\. One thing first: Rent \(\$1,400\) is still unpaid\. The bank copy is from Dec 5, so this may be off\.$/);
  });
  it("tickets → how much? → a price answers it", async () => {
    const r = await say("Can we afford these hockey tickets + adventure?");
    expect(r.reply.text).toMatch(/^How much are the hockey tickets and adventure, all in\? Entertainment has \$60 left this month\./);
    const r2 = await say("about $140");
    expect(r2.intent).toMatchObject({ k: "afford", q: { amount: 140, kind: "fun" } });
    expect(r2.reply.text).toMatch(/^It fits this paycheck, not the Entertainment envelope \(\$60 left there\)\./);
  });
});
