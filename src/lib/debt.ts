/* One debt plan (Dec 29, his pick #4). A minute a month: the balances, and Perch works out the day the cards are gone,
   which card gets the extra, and how much sooner a payment made it. Snowball (smallest first) or avalanche (highest rate
   first), his choice, side by side. Loans are listed on their own: extra money there waits until he's checked forgiveness.
   This file is the math and the words (pure, for tests) and the store. Perch never moves money. */
import { useLiveQuery } from "dexie-react-hooks";
import { itemStore, newId, type Item } from "./items";
import { addDays, today as todayKey } from "./time";
import { dayKey } from "./dayKey";
import { db } from "./db";
import { setWithUndo, useSetting } from "./settings";
import { joy } from "./joy";

export interface Debt extends Item {
  name: string; kind: "card" | "loan"; balance: number; rate: number | null; min: number | null;
  at: string; made: number; bank?: boolean; log?: { day: string; balance: number; paid?: number }[]; start?: number; // start: the most it's been since he added it
}
export type Method = "snowball" | "avalanche";
export interface DebtPlan { method: Method; monthly: number | null }
export const PLAN0: DebtPlan = { method: "snowball", monthly: null };
export const debtStore = itemStore<Debt>("debt");
export const useDebtPlan = () => useSetting<DebtPlan>("debtplan", PLAN0);
export const debtPlan = async (): Promise<DebtPlan> => ({ ...PLAN0, ...((await db.settings.get("debtplan"))?.value as DebtPlan | undefined) });
export async function setDebtPlan(x: Partial<DebtPlan>): Promise<() => Promise<void>> { return setWithUndo("debtplan", { ...(await debtPlan()), ...x }); }

/* ---------- math ---------- */
/** What cards that carry a balance charge on average (LendingTree, third quarter 2026). Used, and said so, until he gives the real one. */
export const USUAL_RATE = 22.36;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const rateOf = (d: Debt) => d.rate ?? (d.kind === "card" ? USUAL_RATE : 0);
/** The least he must pay: what he said, else what card companies usually ask (1% of the balance and the interest, $25 at least). */
export const minOf = (d: Debt) => Math.min(d.balance, d.min ?? (d.kind === "card" ? Math.max(25, r2(d.balance * 0.01 + (d.balance * rateOf(d)) / 1200)) : 0));
export const openCards = (ds: Debt[]) => ds.filter((d) => d.kind === "card" && d.balance > 0.5);
export const orderOf = (ds: Debt[], m: Method) => [...ds].sort((a, b) => (m === "snowball" ? a.balance - b.balance || rateOf(b) - rateOf(a) : rateOf(b) - rateOf(a) || a.balance - b.balance) || a.name.localeCompare(b.name));

export interface Payoff { ok: boolean; days: number; done: string; interest: number; order: { id: string; name: string; done: string }[]; target: Debt | null; toTarget: number; needs: number }
const daysIn = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
const plusMonths = (day: string, n: number) => { const m = +day.slice(5, 7) - 1 + n; return `${+day.slice(0, 4) + Math.floor(m / 12)}-${String((((m % 12) + 12) % 12) + 1).padStart(2, "0")}-01`; };
/** What's still to come this month. A balance he gave on the 20th already has most of the month's payments in it, and what he's
    told me he paid since counts too. So the date holds still from day to day, and only a real extra moves it. */
export function restOfMonth(cards: Debt[], monthly: number, today: string): number {
  const m = today.slice(0, 7), sets = cards.map((d) => (d.log?.find((l) => l.paid == null)?.day ?? d.at)).filter((x) => x.slice(0, 7) === m).sort(), from = sets[sets.length - 1] ?? `${m}-01`;
  const part = sets.length ? (daysIn(today) - +from.slice(8)) / daysIn(today) : 1;
  let paid = 0;
  for (const d of cards) for (const l of d.log ?? []) { if (l.paid == null && l.day === from) break; if (l.paid != null && l.day.slice(0, 7) === m && l.day >= from) paid += l.paid; } // newest first
  return Math.max(0, r2(monthly * part - paid));
}
/** A month at a time: every card gets its minimum, the rest goes to the first in line, and a finished card's money rolls on.
    `all`: everything he keeps. Loans are left out (their payments aren't the cards' money); a card that's gone still counts for
    what it took this month. So every screen that asks gets the same day. */
export function payoff(all: Debt[], monthly: number, method: Method, today: string): Payoff {
  const cards = all.filter((d) => d.kind === "card"), line = orderOf(openCards(cards), method), needs = r2(line.reduce((a, d) => a + minOf(d), 0)), none = { days: 0, done: today, interest: 0, order: [], target: line[0] ?? null, toTarget: 0, needs };
  if (!line.length) return { ok: true, ...none };
  const first = r2(Math.min(line[0].balance, Math.max(0, monthly - line.slice(1).reduce((a, d) => a + minOf(d), 0))));
  const s = line.map((d) => ({ d, bal: d.balance, min: minOf(d), done: "" })), order: Payoff["order"] = [], here = daysIn(today), now = +today.slice(8);
  let interest = 0;
  for (let n = 0; n <= 720; n++) {
    const start = n ? plusMonths(today, n) : today, share = n ? 1 : (here - now) / here, had = n ? monthly : restOfMonth(cards, monthly, today), before = s.reduce((a, x) => a + x.bal, 0);
    let pool = had;
    for (const x of s) if (x.bal > 0) { const i = ((x.bal * rateOf(x.d)) / 1200) * share; x.bal += i; interest += i; }
    for (const x of s) if (x.bal > 0) { const p = Math.min(x.bal, x.min, pool); x.bal -= p; pool -= p; }
    for (const x of s) if (x.bal > 0 && pool > 0) { const p = Math.min(x.bal, pool); x.bal -= p; pool -= p; }
    const left = s.reduce((a, x) => a + Math.max(0, x.bal), 0), span = n ? daysIn(start) - 1 : here - now, end = addDays(start, left > 0.005 || !had ? span : Math.round(span * ((had - pool) / had)));
    for (const x of s) if (!x.done && x.bal <= 0.005) { x.bal = 0; x.done = end; order.push({ id: x.d.id, name: x.d.name, done: end }); }
    if (left <= 0.005) return { ok: true, days: daysApart(today, end), done: end, interest: r2(interest), order, target: line[0], toTarget: first, needs };
    if (n > 1 && left >= before - 0.005) break; // it isn't shrinking
  }
  return { ok: false, ...none, toTarget: first };
}
const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const MONTH = 30.4375;
/** What he pays now: his number, else just the minimums. */
export const monthlyOf = (p: DebtPlan, cards: Debt[]) => p.monthly ?? r2(openCards(cards).reduce((a, d) => a + minOf(d), 0));
/** A loan on its own: does the payment cover its interest, and when is it done? */
export function loanWords(d: Debt, today: string): string {
  if (d.balance <= 0.5) return "Paid off";
  if (d.rate == null) return d.min ? `${money(d.min)} a month` : "Tell me its rate and payment";
  const i = r2((d.balance * d.rate) / 1200);
  if (!d.min) return `${money(i)} a month in interest`;
  if (d.min <= i + 0.5) return `${money(d.min)} a month doesn't cover the interest, ${money(i)}`;
  const n = Math.ceil(-Math.log(1 - (d.balance * d.rate) / 1200 / d.min) / Math.log(1 + d.rate / 1200)), when = addDays(today, Math.round(n * MONTH));
  return `${money(d.min)} a month · done ${monthYear(when)}`;
}
/** From his bank, when a card there goes by the same name: its balance keeps itself up to date. "Visa" is on most of them, so it
    takes a word of its own to match ("Prime Visa" isn't the bank's Visa Platinum); just "Visa" is the bank's only one, if no other
    card here is. Each of the bank's cards is one of his. */
const PLAIN_WORD = /^(?:card|credit|the|bank|account|iccu|visa|master|mastercard|debit)$/;
export function withBank(ds: Debt[], accounts: { name: string; type: string; subtype: string; current: number | null; updated: number }[]): Debt[] {
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 2), own = (s: string) => words(s).filter((x) => !PLAIN_WORD.test(x));
  const left = accounts.filter((a) => (a.type === "credit" || /credit/.test(a.subtype)) && typeof a.current === "number"), is = new Map<string, (typeof left)[number]>(), cards = ds.filter((d) => d.kind === "card");
  const take = (d: Debt, a: (typeof left)[number] | undefined) => { if (a) { is.set(d.id, a); left.splice(left.indexOf(a), 1); } };
  for (const d of cards) if (own(d.name).length) take(d, left.find((a) => own(d.name).some((w) => own(a.name).includes(w))));
  for (const d of cards) if (!own(d.name).length) { const fit = left.filter((a) => words(d.name).some((w) => /^(?:visa|master|mastercard)$/.test(w) && words(a.name).includes(w))); if (fit.length === 1) take(d, fit[0]); }
  return ds.map((d) => {
    const a = is.get(d.id), day = a?.updated ? dayKey(new Date(a.updated)) : ""; // his day, not London's
    const wait = d.log?.[0]?.paid != null ? addDays(d.at, 3) : d.at; // a payment he told me about takes a few days to reach the bank
    return a && day >= wait ? { ...d, balance: Math.max(0, a.current!), at: day, bank: true, log: [{ day, balance: a.current! }, ...(d.log ?? [])] } : d;
  });
}

/** Everything he keeps, with the balances his bank already knows. */
export async function cardsNow(): Promise<Debt[]> { return withBank(await debtStore.all(), ((await db.bank.get("status"))?.data as { accounts?: Parameters<typeof withBank>[1] } | undefined)?.accounts ?? []); }
export function useCards(): Debt[] | undefined { return useLiveQuery(cardsNow, [], undefined); }

/* ---------- words ---------- */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthYear = (d: string) => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const list = (x: string[]) => (x.length <= 1 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`);
/** "9 days sooner", "2 months later", "" */
export function moved(before: Payoff, after: Payoff): string {
  if (!before.ok || !after.ok) return "";
  const n = before.days - after.days, a = Math.abs(n);
  return !a ? "" : `${a < 60 ? `${a} ${a === 1 ? "day" : "days"}` : `${Math.round(a / MONTH)} months`} ${n > 0 ? "sooner" : "later"}`;
}
export function planWords(ds: Debt[], p: DebtPlan, today: string): string {
  const cards = openCards(ds); if (!cards.length) return ds.some((d) => d.kind === "card") ? "Your cards are paid off." : "";
  const m = monthlyOf(p, cards), x = payoff(ds, m, p.method, today), bare = p.monthly == null;
  if (!x.ok) return m < x.needs ? `The minimums come to ${money(x.needs)} a month, and you've set ${money(m)}.` : `At ${money(m)} a month, the cards don't go down.`;
  return `At ${money(m)} a month${bare ? ", just the minimums" : ""}, your cards are gone by ${monthYear(x.done)}. That's ${money(x.interest)} in interest.${!bare && cards.length > 1 && x.target ? ` ${x.target.name} is first.` : ""}`;
}
/** How the two ways compare, in one line. */
export function compare(ds: Debt[], monthly: number, today: string): string {
  const a = payoff(ds, monthly, "snowball", today), b = payoff(ds, monthly, "avalanche", today);
  if (!a.ok || !b.ok || openCards(ds).length < 2) return "";
  const d = r2(a.interest - b.interest), first = [a.target?.name, b.target?.name];
  if (first[0] === first[1] && Math.abs(d) < 1) return "Both ways pick the same card, so there's no wrong choice.";
  const t = moved(a, b);
  return Math.abs(d) < 1 ? "Both cost about the same." : `Highest rate first saves ${money(d)}${t ? `, and finishes ${t}` : ""}. Smallest first gets a win sooner.`;
}
export const unknownRates = (ds: Debt[]) => openCards(ds).filter((d) => d.rate == null).map((d) => d.name);
export const guessNote = (ds: Debt[]) => { const u = unknownRates(ds); return u.length ? `Using ${Math.round(USUAL_RATE)}%, the usual, for ${list(u)} until you give me the real rate.` : ""; };

/** What a sum would do on the cards instead: "28 days sooner". For the trade-offs (his hunting gear next to the plan). */
export function instead(ds: Debt[], p: DebtPlan, amount: number, today: string): string {
  const cards = openCards(ds); if (!cards.length || amount <= 0) return "";
  const m = monthlyOf(p, cards), a = payoff(ds, m, p.method, today), t = a.target; if (!a.ok || !t) return "";
  let left = amount; const after = [...orderOf(cards, p.method).map((d) => { const x = Math.min(left, d.balance); left -= x; return { ...d, balance: r2(d.balance - x) }; }), ...ds.filter((d) => !cards.includes(d))];
  const b = payoff(after, m, p.method, today); return a.days - b.days >= 2 ? moved(a, b) : "";
}

/* ---------- once a month ---------- */
export const STALE = 30;
/** The cards whose balance is a month old. */
export const stale = (ds: Debt[], today: string) => openCards(ds).filter((d) => d.at <= addDays(today, -STALE));

/* ---------- changes ---------- */
export const nameOfDebt = (s: string) => { const x = s.replace(/^(?:the|my|our)\s+/i, "").replace(/\b(?:balance|bill|account)\b/gi, "").replace(/\s+/g, " ").trim(); return x.charAt(0).toUpperCase() + x.slice(1); };
export async function saveDebt(x: Partial<Debt> & { name: string }, paid?: number, day = todayKey()): Promise<{ debt: Debt; undo: () => Promise<void> }> {
  const was = x.id ? await debtStore.get(x.id) : null, bal = x.balance ?? was?.balance ?? 0;
  const debt: Debt = { id: was?.id ?? newId(), name: x.name.trim(), kind: x.kind ?? was?.kind ?? (/\bloans?\b/i.test(x.name) ? "loan" : "card"), balance: r2(bal), rate: x.rate !== undefined ? x.rate : was?.rate ?? null, min: x.min !== undefined ? x.min : was?.min ?? null,
    at: x.balance !== undefined || !was ? day : was.at, made: was?.made ?? Date.now(), start: Math.max(was?.start ?? 0, bal, was?.balance ?? 0), log: x.balance !== undefined || !was ? [{ day, balance: r2(bal), ...(paid != null ? { paid: r2(paid) } : {}) }, ...(was?.log ?? []).filter((l) => paid != null || l.paid != null || l.day !== day)].slice(0, 60) : was.log };
  const undo = await debtStore.save(debt);
  if (was && was.balance > 0.5 && debt.balance <= 0.5) joy("closed"); // one gone
  return { debt, undo };
}
export interface Paid { debt: Debt; before: Payoff; after: Payoff; gone: boolean; next: Debt | null; undo: () => Promise<void> }
/** He paid some: the balance comes down, and what that did to the date. */
export async function payDebt(id: string, amount: number, all: Debt[], plan: DebtPlan, day = todayKey()): Promise<Paid | null> {
  const d = all.find((x) => x.id === id); if (!d) return null;
  const m = monthlyOf(plan, all), before = payoff(all, m, plan.method, day), { debt, undo } = await saveDebt({ id, name: d.name, balance: Math.max(0, r2(d.balance - amount)) }, Math.min(amount, d.balance), day);
  const after = payoff(all.map((x) => (x.id === id ? { ...debt } : x)), m, plan.method, day);
  return { debt, before, after, gone: debt.balance <= 0.5, next: after.target, undo };
}
/** He didn't pay it after all: that payment comes back off the card. Null when the card has a real balance given since (that stands). */
export async function takeBack(amount: number, day: string): Promise<(() => Promise<void>) | null> {
  for (const d of await debtStore.all()) {
    const log = d.log ?? [], i = log.findIndex((l) => l.paid != null && l.day === day && (Math.abs(l.paid - amount) < 0.005 || (l.balance === 0 && l.paid <= amount)));
    if (i < 0 || log.slice(0, i).some((l) => l.paid == null)) continue;
    const paid = log[i].paid!, rest = [...log.slice(0, i).map((l) => ({ ...l, balance: r2(l.balance + paid) })), ...log.slice(i + 1)];
    return debtStore.save({ ...d, balance: r2(d.balance + paid), at: rest[0]?.day ?? d.at, log: rest });
  }
  return null;
}
/** "That moved the date up 9 days." or "Right on track for August 2027." */
export function paidWords(p: Paid): string {
  const d = p.debt; if (d.kind === "loan") return `${money(d.balance)} to go.`;
  if (p.gone) return p.next ? `${d.name} is paid off! Its money goes to ${p.next.name} now.` : "That's the last of it. Your cards are paid off!";
  const mv = p.before.ok && p.after.ok && p.before.days - p.after.days >= 2 ? moved(p.before, p.after) : "";
  return `${money(d.balance)} to go.${!p.after.ok ? "" : mv ? ` That moved the date up ${mv.replace(/ sooner$/, "")}, to ${monthYear(p.after.done)}.` : ` Right on track for ${monthYear(p.after.done)}.`}`;
}

/* ---------- what he says ---------- */
export type DebtSaid =
  | { do: "set"; name: string; balance?: number; rate?: number; min?: number } | { do: "paid"; name: string | null; amount: number }
  | { do: "monthly"; amount: number } | { do: "method"; method: Method } | { do: "whatif"; amount: number; once?: boolean }
  | { do: "ask"; q: "when" | "owe"; name: string | null } | { do: "open" };
const NAMED = "(?:visa(?: platinum)?|prime visa|platinum(?: card)?|master ?card|amex|american express|discover(?: card)?|capital one|chase(?: (?:card|visa|prime))*|(?:amazon|prime|iccu|costco|target|lowe'?s|home depot|care ?credit)(?: (?:card|visa))+|(?:credit )?cards?|student loans?|(?:car|truck|auto|personal|parent) loan|loans?)";
const num = (s: string) => +s.replace(/[$,]/g, "");
const AMT = "\\$?([\\d,]+(?:\\.\\d{1,2})?)(k)?";
const amt = (a: string, k?: string) => num(a) * (k ? 1000 : 1);
/** One he already keeps, by a word of its name ("the visa" → Visa Platinum). */
export function debtNamed(said: string, ds: Pick<Debt, "id" | "name" | "kind">[]): string | null {
  const w = said.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((x) => x && !/^(?:the|my|our|card|cards|credit|balance|bill|account)$/.test(x)), cards = ds.filter((d) => d.kind === "card");
  if (!w.length) return cards.length === 1 ? cards[0].id : null;
  const has = (n: string) => n.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).map((x) => x.replace(/s$/, ""));
  return ds.find((d) => w.every((x) => has(d.name).includes(x.replace(/s$/, ""))))?.id ?? null;
}
export function debtSaid(said: string, ds: Pick<Debt, "id" | "name" | "kind">[], q: boolean): DebtSaid | null {
  const t = said.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, ""), s = t.toLowerCase();
  const known = ds.length ? `(?:${NAMED}|${ds.map((d) => d.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})` : NAMED, N = `(?:the |my |our )?(${known})`;
  if (/^(?:(?:open|show)(?: me)? )?(?:the |my |our )?debt(?: (?:plan|snowball|payoff))?$/.test(s)) return { do: "open" };
  if (/^(?:use|switch to|do|try) (?:the )?(?:debt )?(snowball|avalanche)(?: (?:method|plan))?$/.test(s)) return { do: "method", method: /snow/.test(s) ? "snowball" : "avalanche" };
  if (/^(?:when (?:will|can|do) (?:we|i) (?:be )?(?:debt[- ]free|out of debt|get out of debt|done with (?:the |our )?(?:cards?|debt))|when (?:will|are|is) (?:the |our |my )?(?:credit )?(?:cards?|debt|visa|chase)(?: card)? (?:be )?(?:gone|paid off|done)|how long (?:until|till|before) (?:we'?re|we are|i'?m) (?:debt[- ]free|out of debt))\b/.test(s)) return { do: "ask", q: "when", name: null };
  let m = new RegExp(`^(?:how much|what) (?:do|does) (?:we|i) (?:still )?owe(?: (?:on|for) ${N})?(?: (?:right now|now|in all|total|altogether))?$`).exec(s) ?? new RegExp(`^(?:what'?s|what is|how much is) ${N}(?:'s)? (?:balance|at|down to)$`).exec(s) ?? new RegExp(`^(?:what'?s|what is) the balance on ${N}$`).exec(s);
  if (m) return { do: "ask", q: "owe", name: m[1] && !/^(?:credit )?cards?$/.test(m[1]) ? m[1] : null };
  if (/^(?:how'?s|how is|how are) (?:the |our |my )?(?:debt|cards|credit cards|debt plan|snowball)(?: (?:plan|coming|going|looking|doing))*(?: along)?$/.test(s)) return { do: "ask", q: "when", name: null };
  m = new RegExp(`^what (?:if|happens if) (?:we|i) (?:paid|pay|put|did|threw) ${AMT}(?: (?:dollars|bucks))?(?: (?:a|per|each|every) month)?(?: (?:on|to|toward|towards|at) .+)?$`).exec(s); if (m && (/month/.test(s) || /\b(?:cards?|debt|visa|chase)\b/.test(s))) return { do: "whatif", amount: amt(m[1], m[2]), ...(/month/.test(s) ? {} : { once: true }) };
  m = new RegExp(`^(?:what (?:would|does|will)|how much (?:would|does|will)) (?:an? )?(?:extra )?${AMT}(?: extra)?(?: (?:dollars|bucks))? (?:do|help|matter)(?: (?:for|on|to|with) (?:the |our |my )?(?:credit )?(?:cards?|debt|plan|date))?$`).exec(s); if (m && /card|debt|plan|date/.test(s)) return { do: "whatif", amount: amt(m[1], m[2]), once: true };
  if (q) return null;
  m = new RegExp(`^(?:(?:we'?ll|we will|i'?ll|i will|let'?s|we can|i can|plan (?:on|to)|we'?re going to|we)\\s+)?(?:pay|paying|put|putting|throw|do)(?:ing)? ${AMT}(?: (?:dollars|bucks))? (?:a|per|each|every) month (?:on|to|toward|towards|at|against|into) (?:the |our |my )?(?:credit )?(?:cards?|debts?|debt plan|plan|snowball)$`).exec(s); if (m) return { do: "monthly", amount: amt(m[1], m[2]) };
  m = new RegExp(`^(?:i |we )?(?:just )?(?:paid|put|sent|threw)(?: an?)?(?: extra)? ${AMT}(?: (?:dollars|bucks))?(?: extra)? (?:on|to|toward|towards|at|against|down on) ${N}(?: today| yesterday| this morning)?$`).exec(s); if (m && !(/^(?:i |we )?(?:just )?put\b/.test(s) && !/\bextra\b|\b(?:toward|towards|against|down on)\b/.test(s))) { const name = /^(?:credit )?cards?$/.test(m[3]) ? null : m[3]; if (name ? debtNamed(name, ds) : ds.some((d) => d.kind === "card")) return { do: "paid", name, amount: amt(m[1], m[2]) }; } // "put $20 on the card" is spending
  // "The Visa balance is $4,860", "we owe 2,140 on the Chase card at 24.99%, minimum 85", "student loans are 50,000 at 5.5 percent".
  const bal = new RegExp(`^${N}(?: balance)? (?:is|=|was|are|is at|is down to|down to|went down to|is now|now)(?: about| around)? ${AMT}(?![\\d.,]*\\d)(?! ?(?:%|percent|this month|a month|due))(?!\\w)`).exec(s) ?? new RegExp(`^${N}: ?${AMT}(?![\\d.,]*\\d)(?! ?(?:%|percent))(?!\\w)`).exec(s);
  const owe = new RegExp(`^(?:we |i )?(?:still )?owe(?: about| around)? ${AMT}(?: (?:dollars|bucks))? (?:on|for|in) ${N}\\b`).exec(s) ?? new RegExp(`^(?:the )?balance (?:on|of) ${N} is(?: about| around)? ${AMT}\\b`).exec(s);
  const rate = new RegExp(`(?:at|rate (?:is|of)|apr (?:is|of)|interest (?:is|of)|charges?|is)(?: about| around)? (\\d{1,2}(?:\\.\\d{1,3})?) ?(?:%|percent)`).exec(s) ?? /\b(?:rate|apr)(?: (?:on|for) .+)? is(?: about| around)? (\d{1,2}(?:\.\d{1,3})?)$/.exec(s), min = new RegExp(`(?:min(?:imum)?(?: payment)?|payment)(?: is| of)?(?: about| around)? ${AMT}`).exec(s) ?? new RegExp(`${AMT} (?:a month )?min(?:imum)?\\b`).exec(s) ?? new RegExp(`^(?:the |my |our )?min(?:imum)?(?: payment)? (?:on|for) .+ is(?: about| around)? ${AMT}$`).exec(s), about = new RegExp(`\\b${N}\\b`).exec(s);
  const more = { ...(rate && +rate[1] <= 45 ? { rate: +rate[1] } : {}), ...(min ? { min: amt(min[1], min[2]) } : {}) };
  const plainCard = (n: string) => /^(?:credit )?cards$|^loans?$/.test(n) || (/^(?:credit )?card$/.test(n) && ds.filter((d) => d.kind === "card").length !== 1);
  if (bal && (/balance/.test(s) || rate || min || amt(bal[2], bal[3]) >= 500 || /down to/.test(s)) && !plainCard(bal[1])) return { do: "set", name: bal[1], balance: amt(bal[2], bal[3]), ...more };
  if (owe) { const byOf = /^(?:the )?balance/.test(s), name = byOf ? owe[1] : owe[3], a = byOf ? amt(owe[2], owe[3]) : amt(owe[1], owe[2]); if (!plainCard(name)) return { do: "set", name, balance: a, ...more }; }
  if (about && !plainCard(about[1]) && Object.keys(more).length && new RegExp(`^(?:the )?(?:${known}|(?:rate|apr|interest(?: rate)?|min(?:imum)?(?: payment)?) (?:on|for) (?:the |my |our )?${known})\\b`).test(s.replace(/^(?:my|our) /, "")) && s.split(" ").length <= 12) return { do: "set", name: about[1], ...more };
  return null;
}
