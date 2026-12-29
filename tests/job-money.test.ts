/* Job money (Dec 29): the parts always make the whole, quotes are heard, and the numbers he'd ask for are right. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/lib/db";
import { POTS, SPLIT0, gotPaid, madeIn, movedIt, nextTaxDay, nudgeOf, outStore, potOf, resplit, saveSplit, shift, spendFrom, splitOf, splitWords, stillToMove, toMove, type SplitPlan } from "../src/lib/job-money";
import { finishJob, invoiceText, jobSaid, jobStore, newJob, nextNo, patchJob, potSaid, quoteSaid, quoteText, quoted, saidYes, stage, startClock, type Job } from "../src/lib/jobs";
import { debtStore, saveDebt } from "../src/lib/debt";

const J = (x: Partial<Job> = {}): Job => ({ id: "s", client: "Smith", what: "Deck repair", rate: 5000, clock: [], parts: [], day: "2026-12-29", made: 1, ...x });
beforeEach(async () => { await db.settings.clear(); });

describe("the split", () => {
  it("$300: 75 held, then 135, 45, 45", () => { expect(splitOf(30000, SPLIT0)).toEqual({ tax: 7500, cards: 13500, savings: 4500, hunting: 4500 }); expect(splitWords(splitOf(30000, SPLIT0), 8000)).toBe("Hold $75 for taxes. Then $135 to cards, $45 to savings, $45 to hunting. $80 for materials is yours back."); });
  it("always adds up to the labor, never below zero, whole dollars but for the odd cents", () => {
    for (const p of [SPLIT0, { ...SPLIT0, tax: 0 }, { ...SPLIT0, tax: 50, cards: 0, savings: 0, hunting: 100 }, { ...SPLIT0, tax: 30, cards: 35, savings: 35, hunting: 30 }] as SplitPlan[]) for (const cards of [true, false]) for (const l of [0, 1, 37, 1250, 1999, 2000, 3333, 30000, 31250, 98765, 123456789]) {
      const c = splitOf(l, p, cards); expect(POTS.reduce((n, k) => n + c[k], 0)).toBe(l); for (const k of POTS) expect(c[k]).toBeGreaterThanOrEqual(0); if (l >= 2000) expect(POTS.filter((k) => c[k] % 100).length).toBeLessThanOrEqual(1);
    }
  });
  it("no cards left: their share goes to savings", () => { expect(splitOf(30000, SPLIT0, false)).toEqual({ tax: 7500, cards: 0, savings: 18000, hunting: 4500 }); });
  it("moving one share keeps the three at 100", () => {
    let p: SplitPlan = SPLIT0; for (const [k, n] of [["hunting", 5], ["hunting", 95], ["hunting", 5], ["cards", 5], ["savings", -5], ["cards", -100], ["savings", 45]] as const) { p = shift(p, k, n); expect(p.cards + p.savings + p.hunting).toBe(100); for (const x of [p.cards, p.savings, p.hunting]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100); } }
    expect(shift(SPLIT0, "hunting", 5)).toMatchObject({ cards: 55, savings: 20, hunting: 25 });
  });
});

describe("from quote to paid", () => {
  it("a quote isn't a job until they say yes (or he starts the clock)", async () => {
    const { job } = await newJob({ client: "Smith", what: "The deck", quote: { hours: 6, materials: 8000, day: "2026-12-29" } });
    expect(stage(job)).toBe("quote"); expect(quoted(job)).toBe(38000); expect(quoteText(job)).toBe("Hi Smith, here's a quote for the deck.\nWork: about 6 hours at $50 an hour = $300\nMaterials: about $80\nTotal: about $380\nWant me to put you on the calendar?\nAnthony\nSalt and Light Constructs");
    await saidYes(job.id); expect(stage((await jobStore.get(job.id))!)).toBe("open");
    const b = (await newJob({ client: "Jones", quote: { hours: 2, materials: 0, day: "2026-12-29" } })).job; await startClock(b.id); expect(stage((await jobStore.get(b.id))!)).toBe("open");
  });
  it("one price says no 'about'", () => { expect(quoteText(J({ flat: 90000, quote: { hours: 0, materials: 0, day: "2026-12-29" } }))).toContain("Work: $900\nTotal: $900\n"); });
  it("invoice numbers count up and stay put", async () => {
    const a = (await newJob({ client: "A", flat: 10000 })).job, b = (await newJob({ client: "B", flat: 10000 })).job; await finishJob(a.id); await finishJob(b.id);
    expect([(await jobStore.get(a.id))!.no, (await jobStore.get(b.id))!.no]).toEqual([1001, 1002]); await patchJob(a.id, { doneAt: null }); await finishJob(a.id); expect((await jobStore.get(a.id))!.no).toBe(1001); expect(nextNo([])).toBe(1001);
    expect(invoiceText((await jobStore.get(a.id))!, 0, "Venmo, check or cash")).toMatch(/^Salt and Light Constructs\nInvoice 1001 · \w+ \d+, \d{4}\n\nHi A, all done\.\nWork: \$100\nTotal: \$100\nVenmo, check or cash\nThank you! Anthony$/);
  });
  it("paid: split once, move each, the cards' share comes off the card, undo puts it all back", async () => {
    const v = await saveDebt({ name: "Visa", balance: 4860, rate: 18, min: 120 }), { job } = await newJob({ client: "Smith", flat: 30000, parts: [{ id: "p", name: "Screws", cents: 8000 }] }); await finishJob(job.id);
    const r = (await gotPaid(job.id))!; expect(r.job.split).toMatchObject({ labor: 30000, back: 8000, cents: { tax: 7500, cards: 13500, savings: 4500, hunting: 4500 } }); expect(toMove(r.job)).toEqual(["tax", "cards", "savings", "hunting"]);
    await saveSplit({ hunting: 40, cards: 40, ok: true }); await resplit(job.id); expect((await jobStore.get(job.id))!.split!.cents.hunting).toBe(9000);
    const m = (await movedIt(job.id, "cards"))!; expect(m.words).toMatch(/^\$90 on Visa\. \$4,770 to go\./); expect((await debtStore.get(v.debt.id))!.balance).toBe(4770); expect(await movedIt(job.id, "cards")).toBeNull(); // once
    await saveSplit({ hunting: 0, cards: 80 }); await resplit(job.id); expect((await jobStore.get(job.id))!.split!.cents.hunting).toBe(9000); // money's moving: it stays
    await m.undo(); expect((await debtStore.get(v.debt.id))!.balance).toBe(4860); expect(toMove((await jobStore.get(job.id))!)).toContain("cards"); expect(stillToMove(await jobStore.all())).toHaveLength(1);
  });
  it("the pots: what's moved in, less what he's spent", async () => {
    const { job } = await newJob({ client: "Smith", flat: 30000 }); await finishJob(job.id); await gotPaid(job.id);
    const pot = async () => potOf("hunting", await jobStore.all(), await outStore.all()); expect(await pot()).toMatchObject({ cents: 0, waiting: 4500 });
    await movedIt(job.id, "hunting"); await spendFrom("hunting", 2000, "broadheads"); await spendFrom("hunting", 5000, "", true); const p = await pot(); expect(p).toMatchObject({ cents: 7500, waiting: 0 }); expect(p.lines.map((l) => l.what).sort()).toEqual(["Added", "Broadheads", "Smith"]);
  });
  it("what he's made is labor only, by the day it was paid", () => {
    const at = (d: string) => new Date(d + "T18:00:00").getTime(), js = [J({ id: "a", flat: 30000, parts: [{ id: "p", name: "x", cents: 8000 }], doneAt: 1, paidAt: at("2026-12-30") }), J({ id: "b", flat: 20000, doneAt: 1, paidAt: at("2027-01-05") }), J({ id: "c", flat: 9900, doneAt: 1 })];
    expect(madeIn(js, "month", "2027-01-10")).toMatchObject({ cents: 20000, jobs: 1 }); expect(madeIn(js, "lastmonth", "2027-01-10")).toMatchObject({ cents: 30000, jobs: 1 }); expect(madeIn(js, "year", "2027-01-10")).toMatchObject({ cents: 20000 });
  });
  it("tax days, weekends slid", () => { expect(nextTaxDay("2026-12-29")).toBe("2027-01-15"); expect(nextTaxDay("2027-01-16")).toBe("2027-04-15"); expect(nextTaxDay("2028-01-01")).toBe("2028-01-18".replace("18", "17")); expect(nextTaxDay("2027-09-16")).toBe("2028-01-17"); });
  it("asks about a quiet quote after three days and an unpaid job after a week, one at a time, and waits when told", () => {
    const at = (d: string) => new Date(d + "T18:00:00").getTime(), q = J({ id: "q", quote: { hours: 2, materials: 0, day: "2026-12-29", sentAt: at("2026-12-29") } }), o = J({ id: "o", doneAt: at("2026-12-20"), sentAt: at("2026-12-22") });
    expect(nudgeOf([q], "2026-12-31")).toBeNull(); expect(nudgeOf([q], "2027-01-01")).toMatchObject({ kind: "quote", days: 3 }); expect(nudgeOf([q, o], "2027-01-01")).toMatchObject({ kind: "owed", days: 10 }); expect(nudgeOf([{ ...q, later: "2027-01-04" }], "2027-01-03")).toBeNull();
  });
});

describe("what he says", () => {
  it.each([
    ["quote the Smith job: 6 hours and $80 in materials", { client: "Smith", what: "", hours: 6, materials: 8000, price: null }], ["quote Dave Miller for a fence repair, 4 and a half hours, materials about 120", { client: "Dave Miller", what: "Fence repair", hours: 4.5, materials: 12000, price: null }],
    ["bid the Jones deck at $900", { client: "Jones", what: "Deck", hours: null, materials: 0, price: 90000 }], ["estimate for the Harpers: 8 hours plus $400 of lumber", { client: "Harpers", what: "", hours: 8, materials: 40000, price: null }], ["write a quote for Linda, roller shades, 3 hours", { client: "Linda", what: "Roller shades", hours: 3, materials: 0, price: null }],
  ])("%s", (t, want) => { expect(quoteSaid(t)).toEqual({ do: "quote", ...want }); });
  it.each(["quote for Smith bathroom due thursday", "get a quote on the roof", "ask Chris for a quote for $400 of gravel", "quote of the day", "estimate how long the deck will take", "send the quote to Smith"])("a task, not a quote: %s", (t) => { expect(quoteSaid(t)).toBeNull(); });
  it("yes and no, only when a quote's out", () => {
    const q = J({ quote: { hours: 6, materials: 0, day: "2026-12-29" } }); expect(jobSaid("Smith said yes", [q], false)).toEqual({ do: "yes", id: "s" }); expect(jobSaid("they said yes", [q], false)).toEqual({ do: "yes", id: "s" }); expect(jobSaid("Smith went with someone else", [q], false)).toEqual({ do: "no", id: "s" });
    expect(jobSaid("Smith said yes", [J()], false)).toBeNull(); expect(jobSaid("Abby said yes to dinner", [q], false)).toBeNull();
  });
  it.each([["how much is in the hunting pot", { do: "pot", pot: "hunting" }], ["how much have I made on jobs this year", { do: "made", span: "year" }], ["how much did I make last month", { do: "made", span: "lastmonth" }], ["how much should I hold from $300", { do: "hold", cents: 30000 }]])("%s", (t, want) => { expect(potSaid(t, true)).toEqual(want); });
  it.each(["how much is in savings", "how much is gas", "go hunting saturday", "taxes due january 15", "I spent $200 on groceries"])("not a pot: %s", (t) => { expect(potSaid(t, /^how/.test(t))).toBeNull(); });
});
