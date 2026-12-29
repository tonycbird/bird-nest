/* The low-balance warning (Dec 29): the first day the bank would run out, days ahead, and nothing when it wouldn't. */
import { describe, expect, it } from "vitest";
import { payPeriod, type Bill } from "../src/lib/money-core.js";
import { everyday, lookAhead, lowAnswer, lowAsked, lowBuzzes, lowFix, lowTitle, lowWhy } from "../src/lib/low";
import { moneyAnswer, moneyLine, moneyQ, moneySaid } from "../src/lib/money-words";
import { addDays } from "../src/lib/time";

const bill = (id: string, amount: number, dueDay: number, categoryId: string, o: Partial<Bill> = {}): Bill => ({ id, type: "expense", name: id, amount, dueDay, cadence: "", dueMonth: null, anchorDate: "", categoryId, variesBy: 0, ...o }) as Bill;
const pay = (id: string, amount: number): Bill => bill(id, amount, 0, "", { type: "income", cadence: "biweekly", anchorDate: "2026-04-03" });
const BILLS = [pay("his", 1573.7), pay("hers", 402.82), bill("Rent", 1700, 2, "rent"), bill("Internet", 65, 30, "internet"), bill("Phone", 95, 12, "phone"), bill("Visa", 500, 5, "visa")];
const pp = (day: string, balance: number | null, o: { sorted?: { date: string; amount: number; cat: string | null; hint?: string }[]; paid?: string[]; bills?: Bill[]; marks?: { recurringId: string; date: string }[] } = {}) =>
  payPeriod({ bills: o.bills ?? BILLS, income: new Set(["income"]), optional: new Set(["visa"]), bank: balance == null ? null : { balance }, marks: o.marks }, day, o.sorted ?? [], (r: Bill) => (o.paid ?? []).includes(r.id))!;

describe("a day at a time", () => {
  it("names the first day it runs out, the bill that does it, and what's there before", () => {
    const k = lookAhead(pp("2026-12-29", 1700), "2026-12-29", 0)!;
    expect(k.low).toEqual({ date: "2027-01-02", short: 65, why: { name: "Rent", amount: 1700 }, before: 1635, need: 65, sure: true, aDay: null });
    expect(lowTitle(k.low!, "2026-12-29")).toBe("Saturday looks $65 short"); expect(lowWhy(k.low!)).toBe("Rent takes $1,700, and the bank will have about $1,635."); expect(lowFix(k.low!, "2026-12-29")).toBe("You'd need $65 more by Saturday.");
  });
  it("ordinary spending counts, and it says what a day can cost instead", () => {
    const k = lookAhead(pp("2026-12-29", 1865), "2026-12-29", 40)!; // 100 past the bills, 4 days at 40
    expect(k.low).toMatchObject({ date: "2027-01-02", short: 60, need: 260, sure: false, aDay: 11 }); expect(lowFix(k.low!, "2026-12-29")).toBe("Keep spending to $11 a day until payday, and it clears.");
    expect(lookAhead(pp("2026-12-29", 1865), "2026-12-29", 20)!.low).toMatchObject({ date: "2027-01-04", short: 20 }); // clears rent, runs out before payday
  });
  it("a few dollars short, far off, is a guess and stays quiet until it's near", () => {
    const at = (day: string, bank: number) => lookAhead(pp(day, bank, { paid: day > "2027-01-02" ? ["Rent", "Internet"] : [], sorted: day > "2027-01-02" ? [{ date: "2027-01-02", amount: -1700, cat: "rent" }, { date: "2026-12-30", amount: -65, cat: "internet" }] : [], bills: [...BILLS, bill("Chase", 85, 7, "chase")] }), day, 25)!;
    expect(at("2026-12-28", 2090).low).toBeNull(); // about $10 short on Jan 7, ten days off
    expect(at("2027-01-05", 120).low).toMatchObject({ date: "2027-01-07", short: 15, why: { name: "Chase", amount: 85 }, aDay: 17 }); // two days off: now it's worth saying
  });
  it("nothing wrong: nothing to say, and it knows the lowest day", () => {
    const k = lookAhead(pp("2026-12-29", 2600), "2026-12-29", 20)!;
    expect(k.low).toBeNull(); expect(k.payday).toBe("2027-01-08"); expect(k.least).toEqual({ date: "2027-01-07", balance: 655 });
    expect(lowAnswer(k, "2026-12-29")).toBe("No. The lowest is about $655 on Jan 7, then payday is Jan 8.");
  });
  it("looks past payday: a bill the next check can't carry", () => {
    const heavy = [pay("his", 1573.7), bill("Rent", 1700, 9, "rent")], k = lookAhead(pp("2026-12-29", 100, { bills: heavy }), "2026-12-29", 0)!;
    expect(k.low).toMatchObject({ date: "2027-01-09", short: 26.3, why: { name: "Rent", amount: 1700 } });
  });
  it("says how deep it goes before money comes in", () => { const k = lookAhead(pp("2027-01-11", 60, { bills: [pay("his", 1573.7), bill("Loan", 195, 11, "loan"), bill("Phone", 95, 20, "phone")] }), "2027-01-11", 0)!; expect(k.low).toMatchObject({ date: "2027-01-11", short: 135, need: 230 }); expect(lowFix(k.low!, "2027-01-11")).toBe("You'd need $135 more today, and $230 in all before payday."); });
  it("an extra payoff is his choice: not counted. A paid bill, or one that already left, isn't taken twice", () => {
    expect(lookAhead(pp("2026-12-29", 1765), "2026-12-29", 0)!.low).toBeNull();
    expect(lookAhead(pp("2026-12-31", 1700, { paid: ["Internet"], sorted: [{ date: "2026-12-30", amount: -65, cat: "internet" }] }), "2026-12-31", 0)!.low).toBeNull();
    expect(lookAhead(pp("2027-01-03", 40, { sorted: [{ date: "2027-01-02", amount: -1700, cat: null }, { date: "2026-12-30", amount: -65, cat: null }] }), "2027-01-03", 0)!.low).toBeNull();
  });
  it("said paid but not in the bank yet: still on its way out, today", () => {
    const k = lookAhead(pp("2026-12-31", 50, { paid: ["Internet"], marks: [{ recurringId: "Internet", date: "2026-12-30" }], bills: [pay("his", 1573.7), bill("Internet", 65, 30, "internet")] }), "2026-12-31", 0)!;
    expect(k.low).toMatchObject({ date: "2026-12-31", short: 15 }); expect(lowTitle(k.low!, "2026-12-31")).toBe("Today is $15 short");
  });
  it("no fresh balance: silent. It never cries wolf", () => { expect(lookAhead(pp("2026-12-29", null), "2026-12-29", 40)).toBeNull(); expect(lowAnswer(null, "2026-12-29")).toMatch(/fresh balance/); });
  it("holds for every day of a year: right order, whole numbers of days, no NaN", () => {
    for (let d = "2026-12-20"; d < "2027-12-20"; d = addDays(d, 1)) { const k = lookAhead(pp(d, 900), d, 25)!; expect(k.days[0].date).toBe(d); expect(k.days.length).toBeGreaterThan(1); expect(k.days.length).toBeLessThanOrEqual(15); for (const x of k.days) expect(Number.isFinite(x.balance)).toBe(true); if (k.low) { expect(k.low.short).toBeGreaterThan(0); expect(k.low.date >= d).toBe(true); } }
  });
});

describe("an ordinary day", () => {
  const spend = (day: string, amount: number) => ({ date: day, amount: -amount });
  it("the middle week of six, so one big run doesn't set it", () => {
    const xs = Array.from({ length: 42 }, (_, i) => spend(addDays("2026-12-28", -i), 20)); expect(everyday(xs, "2026-12-29")).toBe(20);
    expect(everyday([...xs, spend("2026-12-24", 900)], "2026-12-29")).toBe(20);
  });
  it("too little history: the bills alone", () => { expect(everyday([spend("2026-12-20", 50)], "2026-12-29")).toBe(0); expect(everyday([], "2026-12-29")).toBe(0); });
});

describe("the buzz", () => {
  const low = lookAhead(pp("2026-12-29", 1700), "2026-12-29", 0)!.low!, T = (s: string) => new Date(s).getTime(), day = (t: number) => { const d = new Date(t); return [d.getDate(), d.getHours()]; };
  it("the next morning, then the evening before; the words fit the day it buzzes", () => {
    const a = lowBuzzes(low, "2026-12-29", T("2026-12-29T19:00:00"), null);
    expect(a.items.map((x) => [x.id, ...day(x.at), x.title])).toEqual([["bill:low:2027-01-02:1", 30, 8, "Saturday looks $65 short"], ["bill:low:2027-01-02:2", 1, 17, "Tomorrow looks $65 short"]]);
    const b = lowBuzzes(low, "2026-12-30", T("2026-12-30T12:00:00"), a.mark); expect(b.items.map((x) => x.id)).toEqual(["bill:low:2027-01-02:2"]); // said once already
    expect(lowBuzzes({ ...low, date: "2027-01-03" }, "2026-12-30", T("2026-12-30T12:00:00"), a.mark).items.map((x) => x.id)).toEqual(["bill:low:2027-01-03:2"]); // moved a day: the same trouble
  });
  it("close by: the same day. Today or gone: nothing", () => {
    expect(day(lowBuzzes({ ...low, date: "2026-12-30" }, "2026-12-29", T("2026-12-29T12:00:00"), null).items[0].at)).toEqual([29, 18]);
    expect(lowBuzzes({ ...low, date: "2026-12-29" }, "2026-12-29", T("2026-12-29T06:00:00"), null).items).toEqual([]); expect(lowBuzzes(null, "2026-12-29", T("2026-12-29T06:00:00"), null).items).toEqual([]);
  });
});

describe("said the same everywhere", () => {
  const p = pp("2026-12-29", 1700), low = lookAhead(p, "2026-12-29", 0), ok = pp("2026-12-29", 2600), fine = lookAhead(ok, "2026-12-29", 20), inc = { paychecks: [], extra: 0, expected: 0, total: 0 };
  it("Today, the brief and Talk", () => {
    expect(moneyLine({ pp: p, low }, "2026-12-29")).toEqual({ text: "$65 short Saturday", day: "", short: true }); expect(moneyLine({ pp: ok, low: fine }, "2026-12-29").short).toBe(false);
    expect(moneySaid({ pp: p, inc, low }, "2026-12-29")).toBe("Heads up on money. Saturday looks $65 short. Rent takes $1,700, and the bank will have about $1,635."); expect(moneySaid({ pp: ok, inc, low: fine }, "2026-12-29")).toBeNull();
    expect(moneyAnswer({ q: "left" }, { pp: p, low, day: "2026-12-29", bank: { balance: 1700, at: 0 } } as never)).toMatch(/^Saturday looks \$65 short\./);
  });
  it("the ways he'd ask", () => {
    for (const s of ["are we going to be short?", "will we overdraft this week?", "will we make it to payday?", "how low will we get before payday?", "do we run out of money before Friday?", "am I going to overdraw?"]) { expect(lowAsked(s), s).toBe(true); expect(moneyQ(s, []), s).toEqual({ q: "low" }); }
    for (const s of ["how short is the meeting?", "are we free Friday?", "will it snow?", "we're short on filters"]) expect(lowAsked(s), s).toBe(false);
  });
});
