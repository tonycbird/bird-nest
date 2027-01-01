/* Money in the day (Dec 27, his words: "optimize our finances through our daily setting"). One number to live on, said the
   same way everywhere: what the bank has, less the bills still to come, less what the next check can't cover, until
   payday. Pure, for tests (money-day.ts has the live side). */
import { $ } from "./afford";
import { dayKey } from "./dayKey";
import type { Paycheck } from "./money-core.js";
import type { moneyNow } from "./budget";
import { lowAnswer, lowAsked, lowFix, lowTitle, lowWhy, type Look } from "./low";

export type MoneyNow = NonNullable<Awaited<ReturnType<typeof moneyNow>>>;
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** "Friday" this week, "Jan 8" after that. */
export function dayWord(iso: string, today: string): string {
  const n = gap(today, iso), d = new Date(iso + "T12:00:00Z");
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n > 1 && n < 7 ? WD[d.getUTCDay()] : `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** The bank has gone quiet (Jan 1, 2027: the money audit). Said wherever a number from it is, so an old one never passes for today's.
    `short`: on a line of its own, where a sentence won't fit. */
export function quietWords(q: { login: boolean; at: number }, today: string, short = false): string {
  if (q.login) return short ? "Sign in to your bank again" : "Your bank needs you to sign in again";
  return `${short ? "No bank update" : "Nothing from the bank"} since ${dayWord(dayKey(new Date(q.at)), today)}`;
}
/** Today's money line: "$937 till Jan 8", and "$72 a day". Short is said in words, never only in a color. */
export function tillLine(p: Paycheck, today: string): { text: string; day: string; short: boolean } {
  const until = dayWord(p.next.start, today);
  if (p.live < -0.5) return { text: `${$(-p.live)} short till ${until}`, day: "", short: true };
  return { text: `${$(Math.max(0, p.live))} till ${until}`, day: p.daysLeft > 1 && p.live >= p.daysLeft ? `${$(p.liveDay)} a day` : "", short: false };
}
/** The line on Today: the day it runs short, when one is coming (Dec 29); else what there is until payday. */
export function moneyLine(m: { pp: Paycheck; low?: Look | null }, today: string): { text: string; day: string; short: boolean } {
  const l = m.low?.low;
  return l ? { text: `${$(l.short)} short ${l.date === today ? "today" : dayWord(l.date, today)}`, day: "", short: true } : tillLine(m.pp, today);
}
/** Where the number comes from, top to bottom, for the card. */
export function tillMath(p: Paycheck): { label: string; amount: number }[] {
  if (p.bank == null) return [{ label: p.landed > 0 ? "This paycheck" : "Paycheck, expected", amount: p.in }, { label: "Bills", amount: -p.billsTotal }, { label: "Spent", amount: -p.spent }, ...(p.hold > 0 ? [{ label: holdFor(p), amount: -p.hold }] : [])].filter((x, i) => i < 1 || Math.abs(x.amount) >= 0.5);
  return [{ label: "In the bank", amount: p.bank }, ...(p.coming > 0 ? [{ label: "Paycheck on its way", amount: p.coming }] : []), ...(p.toCome > 0 ? [{ label: "Bills still to come", amount: -p.toCome }] : []), ...(p.aside > 0 ? [{ label: "Waiting in buckets", amount: -p.aside }] : []), ...(p.hold > 0 ? [{ label: holdFor(p), amount: -p.hold }] : [])];
}
/** The bill the next check can't carry by itself. */
export const bigNext = (p: Paycheck) => [...p.next.bills].filter((b) => !b.optional).sort((a, b) => b.amount - a.amount)[0] ?? null;
const holdFor = (p: Paycheck) => { const b = bigNext(p); return b ? `Kept for ${b.name}` : "Kept for next time"; };

/** Payday (the morning it lands): what came in, the bills before the next one, what there is to live on. */
export interface PaydayFacts { landed: boolean; in: number; bills: number; billCount: number; live: number; day: number; days: number; until: string; hold: number; holdFor: string | null; third: string | null }
export function paydayOf(m: Pick<MoneyNow, "pp" | "inc">, today: string): PaydayFacts | null {
  const p = m.pp;
  if (!p || p.start !== today) return null;
  const of = m.inc.paychecks, n = of.findIndex((x) => x.date === p.start);
  return { landed: p.landed > 0, in: p.in, bills: p.toCome, billCount: p.waiting.length, live: p.live, day: p.liveDay, days: p.daysLeft, until: dayWord(p.next.start, today), hold: p.hold, holdFor: p.hold > 0 ? bigNext(p)?.name ?? null : null,
    third: of.length === 3 && n === 2 ? MONTHS[Number(m.inc.paychecks[1].date.slice(5, 7)) - 1] : null };
}
/** One spoken line for "Read me my day". */
export function moneySaid(m: Pick<MoneyNow, "pp" | "inc"> & { low?: Look | null }, today: string): string | null {
  const p = m.pp; if (!p) return null;
  if (m.low?.low) return `Heads up on money. ${lowTitle(m.low.low, today)}. ${lowWhy(m.low.low)}`;
  if (p.live < -0.5) return `Money is tight: ${$(-p.live)} short until ${dayWord(p.next.start, today)}.`;
  return p.start === today ? `It's payday. After bills, that's about ${$(p.liveDay)} a day until ${dayWord(p.next.start, today)}.` : null;
}

/* ---------- asked in Talk ---------- */
export type MoneyQ = { q: "low" } | { q: "left" } | { q: "payday" } | { q: "bank" } | { q: "env"; name: string } | { q: "spent"; what: string };
const plainOf = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
const stem = (w: string) => w.replace(/(?:ies)$/, "y").replace(/(?:es|s)$/, "");
/** The bucket he means: "groceries", "eating out", "gas". */
const ALSO: [RegExp, RegExp][] = [[/^(?:gas|fuel)(?: money)?$/, /fuel|gas(?!.*(?:house|util))/i], [/^(?:eating out|eat out|restaurants?|dining|dining out|going out)$/, /dining|restaurant|eating out/i], [/^(?:food|grocery|groceries|the store)$/, /grocer/i], [/^(?:coffee)$/, /coffee/i], [/^(?:fun|entertainment)$/, /entertain|fun/i], [/^(?:clothes|clothing)$/, /cloth/i], [/^(?:the baby|baby|baby stuff|diapers)$/, /baby|kid/i], [/^(?:gifts?|presents)$/, /gift/i]];
export function envNamed(said: string, names: string[]): string | null {
  const w = plainOf(said).replace(/^(?:the|our|my) /, "").replace(/ (?:bucket|envelope|budget|money|category)$/, "");
  if (!w) return null;
  const also = ALSO.find(([a]) => a.test(w));
  if (also) { const n = names.find((x) => also[1].test(x)); if (n) return n; }
  const ws = w.split(" ").map(stem);
  return names.find((n) => plainOf(n) === w) ?? names.find((n) => { const ns = plainOf(n).split(/[ /&-]+/).map(stem); return ws.every((x) => x.length > 2 && ns.includes(x)); }) ?? null;
}
const WE = "(?:we|i)", TILL = "(?: (?:left|to spend|left to spend|to live on))?(?: (?:right now|now|today|tonight|this week|this month|(?:until|till|til|before|to) (?:the )?(?:next )?(?:payday|paycheck|(?:we|i) get paid|friday)))?";
const LEFT = [
  new RegExp(`^how much (?:money )?(?:can|could|should) ${WE} spend${TILL}(?: a day| per day)?$`), new RegExp(`^how much money (?:do|have) ${WE}(?: have| got)?${TILL}$`), 
  /^how much (?:do we have|have we got|we got)(?: (?:left|to spend|left to spend|to live on))?(?: (?:right now|now|today|this week|(?:until|till|til|before) (?:payday|friday|(?:we|i) get paid)))?$/, /^how much (?:do i have|have i got) (?:(?:left )?to spend(?: (?:right now|now|today|this week))?|(?:left )?(?:until|till|til|before) (?:payday|(?:we|i) get paid))$/,
  /^(?:how(?:'s| is| are)|how) (?:we |our |the |are we )?(?:doing on |looking on |on )?(?:money|the budget|our budget|budget|finances)(?: looking| doing)?(?: (?:right now|today|this month|this week))?$/, /^what(?:'s| is) left (?:till|until|before|to) payday$/, /^what can (?:we|i) spend(?: today| this week| tonight)?$/, /^(?:are we|am i) (?:ok|okay|good|alright) (?:on|for) money(?: (?:till|until) payday)?$/, /^(?:money|budget)(?: check| status)?$/,
];
const PAYDAY = /^(?:when(?:'s| is| do (?:we|i) get)(?: the| my| our)?(?: next)? (?:payday|paycheck|paid)(?: next| again)?|next (?:payday|paycheck)|is (?:it|today|this friday|friday) (?:a )?payday|how (?:long|many days)(?: is it)? (?:until|till|til|to) (?:payday|(?:we|i) get paid|the next paycheck)|payday)$/;
const BANK = /^(?:what(?:'s| is) (?:in|our balance in|my balance in) (?:(?:the|our|my) )?(?:bank|checking|account|bank account|checking account)|(?:what(?:'s| is) )?(?:our|my|the)? ?(?:bank|checking|account) balance|how much(?: money)? is in (?:(?:the|our|my) )?(?:bank|checking|account|bank account|checking account))(?: right now| today)?$/;
export function moneyQ(said: string, names: string[]): MoneyQ | null {
  const s = plainOf(said);
  if (lowAsked(said)) return { q: "low" };
  if (LEFT.some((r) => r.test(s))) return { q: "left" };
  if (PAYDAY.test(s)) return { q: "payday" };
  if (BANK.test(s)) return { q: "bank" };
  const sp = /^(?:how much|what) (?:have|did|has) (?:we|i) (?:spent|spend|spend so far|spent so far)(?: so far)? (?:on|at|for) (.+?)(?: (?:so far|this month|so far this month|lately))?$/.exec(s);
  if (sp) return { q: "spent", what: sp[1] };
  const x = s.replace(/^what's/, "what 's");
  for (const re of [/^(?:how much|what) (?:money )?(?:is|'s|do (?:we|i) have|have (?:we|i) got|have (?:we|i))(?: left| still)? (?:left )?(?:for|in|on|to spend on) (.+?)(?: (?:this month|right now|left))?$/, /^how(?:'s| is| are)(?: the| our)? (.+?) (?:budget|bucket|envelope)(?: looking| doing)?$/, /^(?:how much )?(.+?) (?:left|budget|bucket|envelope)(?: this month)?$/]) {
    const n = envNamed(re.exec(x)?.[1] ?? "", names); if (n) return { q: "env", name: n };
  }
  return null;
}
/** Answers in whole dollars and one or two short sentences. */
export function moneyAnswer(q: MoneyQ, m: MoneyNow): string {
  const p = m.pp, today = m.day, old = m.quiet ? ` ${quietWords(m.quiet, today)}, so this may be off.` : m.bank == null && m.newest && gap(m.newest, today) > 3 ? ` The bank copy is from ${dayWord(m.newest, today)}, so this may be off.` : "";
  if (q.q === "low") return m.low === undefined ? "I can't see that yet." : lowAnswer(m.low, today);
  if (q.q === "payday") {
    if (!p) return "I don't have your paydays yet. Add them in Money → Bills.";
    if (p.start === today) return `Today. ${p.landed > 0 ? `${$(p.landed)} is in.` : `About ${$(p.expected)}.`}`;
    if (p.start > today) return `It came early: ${$(p.landed)} is in. The next one is ${dayWord(p.next.start, today)}.`;
    const n = gap(today, p.next.start); return `${dayWord(p.next.start, today).replace(/^./, (c) => c.toUpperCase())}${n > 1 ? `, in ${n} days` : ""}. About ${$(p.next.in)}.`;
  }
  if (q.q === "bank") return m.bank ? `${$(m.bank.balance)} in checking.${p && p.toCome > 0 ? ` ${$(p.toCome)} of bills still come out before ${dayWord(p.next.start, today)}.` : ""}` : `I don't have a fresh balance from the bank.${old}`;
  if (q.q === "env") {
    const r = m.rows.find((x) => x.name === q.name); if (!r) return "I can't find that bucket.";
    return `${r.left < -0.5 ? `${r.name} is ${$(-r.left)} over this month.` : `${$(Math.max(0, r.left))} left in ${r.name} this month, of ${$(r.avail)}.`}${old}`;
  }
  if (q.q === "spent") {
    const month = today.slice(0, 7), name = envNamed(q.what, m.rows.map((r) => r.name)), r = name ? m.rows.find((x) => x.name === name) : null;
    if (r) return `${$(r.spent)} on ${r.name} this month.${r.avail > 0 ? ` ${r.left < -0.5 ? `That's ${$(-r.left)} over.` : `${$(Math.max(0, r.left))} left.`}` : ""}${old}`;
    const w = plainOf(q.what).replace(/[^a-z0-9]/g, ""), hits = m.sorted.filter((t) => t.amount < 0 && t.date.slice(0, 7) === month && plainOf(t.name).replace(/[^a-z0-9]/g, "").includes(w));
    if (w.length < 3 || !hits.length) return `Nothing at ${q.what.replace(/\b[a-z]/g, (c) => c.toUpperCase())} this month that I can see.${old}`;
    return `${$(-hits.reduce((a, t) => a + t.amount, 0))} at ${q.what.replace(/\b[a-z]/g, (c) => c.toUpperCase())} this month, ${hits.length === 1 ? "one trip" : `${hits.length} trips`}.${old}`;
  }
  if (!p) return `I can't see this paycheck yet.${old}`;
  const until = dayWord(p.next.start, today), l = m.low?.low;
  if (l) return `${lowTitle(l, today)}. ${lowWhy(l)} ${lowFix(l, today)}${old}`;
  if (p.live < -0.5) return `You're ${$(-p.live)} short until ${until}. ${$(p.toCome)} of bills are still to come.${old}`;
  return `${$(Math.max(0, p.live))} until ${until}, after bills.${p.daysLeft > 1 ? ` That's about ${$(p.liveDay)} a day.` : ""}${old}`;
}
