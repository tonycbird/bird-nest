/* The debt plan (Dec 29): the math holds still from day to day, an extra moves it, and what he says is heard. */
import { describe, expect, it } from "vitest";
import { USUAL_RATE, compare, debtNamed, debtSaid, guessNote, instead, loanWords, minOf, moved, openCards, payoff, planWords, restOfMonth, stale, withBank, type Debt } from "../src/lib/debt";

const D = (name: string, balance: number, rate: number | null = null, min: number | null = null, at = "2026-12-29", x: Partial<Debt> = {}): Debt => ({ id: name.toLowerCase(), name, kind: "card", balance, rate, min, at, made: 1, log: [{ day: at, balance }], ...x });
const pay = (d: Debt, a: number, day: string): Debt => ({ ...d, balance: d.balance - a, at: day, log: [{ day, balance: d.balance - a, paid: a }, ...d.log!] });
const two = [D("Visa", 4860, 15.99, 120), D("Chase", 2140, 24.99, 85)];

describe("the math", () => {
  it("one card, checked by hand: $1,200 at 12% and $400 a month from January", () => {
    // Balance given Dec 31: nothing more this month. Jan 1212-400, Feb 820.12-400, Mar 424.32-400, Apr 24.56.
    const x = payoff([D("Card", 1200, 12, 25, "2026-12-31")], 400, "snowball", "2026-12-31");
    expect(x.ok).toBe(true); expect(x.done.slice(0, 7)).toBe("2027-04"); expect(x.interest).toBeCloseTo(24.57, 1);
  });
  it("no interest: the balance divided by the payment", () => { const x = payoff([D("Card", 1200, 0, 25, "2026-12-31")], 400, "snowball", "2026-12-31"); expect(x.done).toBe("2027-03-31"); expect(x.interest).toBe(0); });
  it("the day holds still while the month goes by", () => {
    const days = ["2026-12-29", "2026-12-31", "2027-01-01", "2027-01-15", "2027-01-31"].map((t) => Date.parse(payoff([D("Cards", 7000, 22.36, 150)], 962.5, "snowball", t).done));
    expect((Math.max(...days) - Math.min(...days)) / 864e5).toBeLessThan(7);
  });
  it("the usual payment is right on track, an extra moves it", () => {
    const day = "2027-01-05", was = payoff(two, 500, "snowball", day), usual = payoff([pay(two[0], 120, day), pay(two[1], 380, day)], 500, "snowball", day), extra = payoff([pay(two[0], 120, day), pay(two[1], 515, day)], 500, "snowball", day);
    expect(Math.abs(was.days - usual.days)).toBeLessThan(2); expect(moved(was, extra)).toMatch(/^\d+ days sooner$/); expect(was.days - extra.days).toBeGreaterThan(5);
  });
  it("what's left to pay this month: all of it on a new month, less after a balance, less what he's paid", () => {
    expect(restOfMonth(two, 500, "2027-01-10")).toBe(500);
    expect(restOfMonth([pay(two[0], 120, "2027-01-05"), two[1]], 500, "2027-01-10")).toBe(380);
    expect(restOfMonth(two, 500, "2026-12-29")).toBeCloseTo((500 * 2) / 31, 1);
  });
  it("snowball takes the smallest, avalanche the highest rate, and avalanche never costs more", () => {
    const x = [D("Visa", 1860, 12.99, 50), D("Chase", 5140, 27.99, 165)], a = payoff(x, 500, "snowball", "2026-12-29"), b = payoff(x, 500, "avalanche", "2026-12-29");
    expect(a.target!.name).toBe("Visa"); expect(b.target!.name).toBe("Chase"); expect(b.interest).toBeLessThan(a.interest); expect(a.toTarget).toBe(335);
    expect(compare(x, 500, "2026-12-29")).toMatch(/^Highest rate first saves \$\d+, and finishes \d+ days sooner\. Smallest first gets a win sooner\.$/); expect(compare(two, 500, "2026-12-29")).toMatch(/^Both ways pick the same card/);
  });
  it("a payment that doesn't cover the interest is said plainly, never a made-up date", () => {
    const x = payoff([D("Card", 7000, 22.36, 150)], 100, "snowball", "2026-12-29"); expect(x.ok).toBe(false);
    expect(planWords([D("Card", 7000, 22.36, 150)], { method: "snowball", monthly: 100 }, "2026-12-29")).toBe("The minimums come to $150 a month, and you've set $100.");
  });
  it("the money always adds up: paid = balances + interest", () => {
    for (const m of [260, 400, 962.5, 7000]) for (const w of ["snowball", "avalanche"] as const) { const x = payoff(two, m, w, "2026-12-31"); expect(x.ok).toBe(true); expect(x.order).toHaveLength(2); const months = x.days / 30.4375; expect(7000 + x.interest).toBeLessThanOrEqual(m * (months + 1.2)); expect(7000 + x.interest).toBeGreaterThan(m * (months - 1.2)); }
  });
  it("no cards, paid off, unknown rates", () => {
    expect(payoff([], 500, "snowball", "2026-12-29").ok).toBe(true); expect(planWords([D("Visa", 0)], { method: "snowball", monthly: 500 }, "2026-12-29")).toBe("Your cards are paid off.");
    expect(guessNote([D("Visa", 900)])).toBe("Using 22%, the usual, for Visa until you give me the real rate."); expect(USUAL_RATE).toBe(22.36); expect(minOf(D("Visa", 20))).toBe(20); expect(minOf(D("Visa", 4000))).toBeCloseTo(114.53, 1);
    expect(openCards([D("Visa", 0.2), D("Loan", 500, 5, 50, "2026-12-29", { kind: "loan" })])).toEqual([]);
  });
  it("a loan: whether the payment covers it, and when it's done", () => {
    const L = (min: number | null, rate: number | null = 5.5) => D("Student loans", 50000, rate, min, "2026-12-29", { kind: "loan" });
    expect(loanWords(L(195), "2026-12-29")).toBe("$195 a month doesn't cover the interest, $229"); expect(loanWords(L(540), "2026-12-29")).toMatch(/^\$540 a month · done \w+ 2037$|2036$/); expect(loanWords(L(null, null), "2026-12-29")).toBe("Tell me its rate and payment");
  });
  it("a want next to the plan", () => { expect(instead(two, { method: "snowball", monthly: 500 }, 450, "2026-12-29")).toMatch(/^\d+ days sooner$/); expect(instead([], { method: "snowball", monthly: 500 }, 450, "2026-12-29")).toBe(""); });
  it("asks once a month, and takes a bank balance when there is one (after a payment, once it's had time to land)", () => {
    expect(stale(two, "2027-01-27")).toHaveLength(0); expect(stale(two, "2027-01-28")).toHaveLength(2);
    const bank = (day: string, current: number) => [{ name: "Visa Platinum", type: "credit", subtype: "credit card", current, updated: Date.parse(day + "T18:00:00Z") }];
    expect(withBank(two, bank("2027-01-02", 4700))[0]).toMatchObject({ balance: 4700, at: "2027-01-02", bank: true }); expect(withBank(two, bank("2027-01-02", 4700))[1].balance).toBe(2140);
    expect(withBank([pay(two[0], 300, "2027-01-02")], bank("2027-01-02", 4860))[0].balance).toBe(4560); expect(withBank([pay(two[0], 300, "2027-01-02")], bank("2027-01-06", 4560))[0].at).toBe("2027-01-06");
    expect(withBank(two, [{ name: "Free Checking", type: "depository", subtype: "checking", current: 900, updated: Date.now() }])).toEqual(two);
  });
});

describe("what he says", () => {
  const ds = [{ id: "v", name: "Visa Platinum", kind: "card" as const }, { id: "c", name: "Chase", kind: "card" as const }], say = (s: string, q = /^(?:what|how|when)/i.test(s)) => debtSaid(s, ds, q);
  it.each([
    ["The Visa balance is $4,860.", { do: "set", name: "visa", balance: 4860 }], ["Visa is at 17.99 percent", { do: "set", name: "visa", rate: 17.99 }], ["we owe 2,140 on the Chase card at 24.99%, minimum 85", { do: "set", name: "chase card", balance: 2140, rate: 24.99, min: 85 }],
    ["the visa minimum is $120", { do: "set", name: "visa", min: 120 }], ["I paid $300 on the Visa", { do: "paid", name: "visa", amount: 300 }], ["put an extra 200 on the cards", { do: "paid", name: null, amount: 200 }], ["we'll pay $500 a month on the cards", { do: "monthly", amount: 500 }],
    ["when will we be debt free", { do: "ask", q: "when", name: null }], ["how much do we owe on the credit cards", { do: "ask", q: "owe", name: null }], ["use avalanche", { do: "method", method: "avalanche" }], ["what if we paid 700 a month", { do: "whatif", amount: 700 }], ["what if I put 450 on the cards", { do: "whatif", amount: 450, once: true }], ["what would $450 do on the cards", { do: "whatif", amount: 450, once: true }], ["debt plan", { do: "open" }],
  ])("%s", (s, want) => { expect(say(s as string)).toEqual(want); });
  it.each(["paid chase", "chase is $92 this month", "visa is 92", "pay the visa", "call Chase about the card", "we owe Dave 40", "put $20 on the card", "what if it rains", "I paid $300 on the truck", "the card is on the desk", "order business cards 500", "visa is due the 14th", "paid $40 for the birthday card"])("not the plan: %s", (s) => { expect(say(s)).toBeNull(); });
  it("the one he means", () => { expect(debtNamed("the visa", ds)).toBe("v"); expect(debtNamed("chase card", ds)).toBe("c"); expect(debtNamed("discover", ds)).toBeNull(); expect(debtNamed("the card", [ds[0]])).toBe("v"); expect(debtNamed("the card", ds)).toBeNull(); });
});
