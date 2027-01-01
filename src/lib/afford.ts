/* "Can we eat out tonight?" "Can we afford hockey tickets + an adventure?" (Dec 11, his words.)
   Talk answers from the budget on the phone: the envelope it comes out of (this month), and this paycheck after
   its bills (until the next payday). Yes, tight (fits the paycheck, not the envelope) or not now: always in words,
   with the numbers. Read only: it never moves money or changes the budget. */

export type Kind = "dining" | "coffee" | "fun" | "gift" | "clothes" | "baby" | "household" | "other";
export interface AffordQ { what: string; amount: number | null; kind: Kind }
export interface EnvRow { key: string; name: string; group: string; left: number; avail: number; spent: number }
export interface PayView { left: number; end: string; next: { start: string; left: number } }
export interface MoneyView {
  day: string;
  rows: EnvRow[];
  pp: PayView | null;
  typical: number | null;      // his usual for this kind of thing (the middle of his last few), when there's one
  late: { name: string; amount: number }[];
  newest: string;              // the newest purchase the bank copy has
  quiet?: string;              // the bank has gone quiet, in words
}
export type Verdict = "yes" | "tight" | "no" | "ask" | "none";

/* ---------- the words ---------- */
const KIND_WORDS: [Kind, RegExp][] = [
  ["coffee", /\b(coffee|latte|starbucks|dutch bros|espresso)\b/],
  ["dining", /\b(eat out|eating out|go out to eat|dinner|lunch|breakfast|brunch|takeout|take out|take-out|restaurant|pizza|burgers?|tacos?|sushi|wings|food truck|doordash|uber ?eats|order (food|in|out)|date night)\b/],
  ["fun", /\b(tickets?|hockey|game|concert|movies?|show|adventure|trip|outing|bowling|golf|ski|skiing|lift pass|fair|zoo|museum|escape room|trampoline|silverwood|fun)\b/],
  ["gift", /\b(gift|present|birthday|christmas)\b/],
  ["clothes", /\b(clothes|shoes|boots|jacket|coat|shirt|jeans)\b/],
  ["baby", /\b(diapers|baby|stroller|crib|car seat|formula)\b/],
  ["household", /\b(home depot|lowe'?s|tools?|supplies|furniture|lamp)\b/],
];
export const kindOf = (s: string): Kind => KIND_WORDS.find(([, re]) => re.test(s))?.[0] ?? "other";

const AFFORD = /\b(afford|in the budget|budget for|room (in the budget|for)|have the money|enough money|(ok|okay) to spend|swing (it|that|this)|spend \$|spend \d)\b|^(can|could|should) (we|i) (eat out|go out to eat|go out for (dinner|lunch|breakfast|coffee)|get takeout|get take out|order (food|in|out|pizza|takeout)|do dinner out|grab dinner|get dinner|get lunch|get coffee|grab coffee|buy|spend)\b/;
/** All the dollar amounts in what he said, added up ("$85 + $40" → 125). Null when there are none. */
export function amountsIn(s: string): number | null {
  const re = /\$\s?(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)|\b(\d{1,6}(?:\.\d{1,2})?)\s*(?:dollars|bucks)\b/g;
  let m: RegExpExecArray | null, sum = 0, n = 0;
  while ((m = re.exec(s))) { sum += parseFloat((m[1] ?? m[2]).replace(/,/g, "")); n++; }
  return n ? Math.round(sum * 100) / 100 : null;
}
/** "Can we eat out tonight?" → { what: "eat out", kind: "dining" }. Null when it isn't an affordability question. */
export function affordQ(said: string): AffordQ | null {
  const s = said.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
  if (!AFFORD.test(s)) return null;
  const what = s
    .replace(/\$\s?\d[\d,.]*|\b\d+(\.\d+)?\s*(dollars|bucks)\b/g, " ")
    .replace(/^(hey |so )?(can|could|should|do) (we|i) /, "")
    .replace(/\b(afford|in the budget|budget for|room in the budget for|room for|have the money for|enough money for|ok to spend|okay to spend|swing it|swing that|swing this|spend)\b/g, " ")
    .replace(/\b(tonight|today|this weekend|this week|tomorrow|these|those|the|some|a|an|on|right now|now|please|still|really|on it)\b/g, " ")
    .replace(/\s*\+\s*/g, " and ").replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").replace(/^(and|for) |( and| for)$/g, "").trim();
  return { what: what || "it", amount: amountsIn(s), kind: kindOf(s) };
}
/** A bare amount after he was asked "how much?" ("about $140", "140", "$85 all in"). */
export function bareAmount(said: string): number | null {
  const m = /^(?:about |around |like |maybe |it'?s |they'?re |~)?\$?\s?(\d{1,6}(?:\.\d{1,2})?)(?: dollars| bucks)?(?: all in| total| for both| together)?[.!]?$/i.exec(said.trim());
  return m ? parseFloat(m[1]) : null;
}

/* ---------- the answer ---------- */
const ENV: Record<Kind, RegExp> = {
  dining: /dining|eat(ing)? out|restaurant/i, coffee: /coffee/i, fun: /entertain|fun|recreation/i, gift: /gift/i,
  clothes: /cloth/i, baby: /baby|kid/i, household: /household/i, other: /personal/i,
};
export function envelopeFor(kind: Kind, rows: EnvRow[]): EnvRow | null {
  return rows.find((r) => ENV[kind].test(r.name)) ?? (kind === "coffee" ? rows.find((r) => ENV.dining.test(r.name)) ?? null : null)
    ?? (kind === "fun" ? rows.filter((r) => r.group === "fun" && r.avail > 0).sort((a, b) => b.left - a.left)[0] ?? null : null);
}
/** His usual: the middle of his last purchases in that envelope (90 days, at least 3), to the nearest $5. */
export function typicalOf(key: string, sorted: { date: string; amount: number; cat: string | null }[], day: string): number | null {
  const from = new Date(Date.parse(day) - 90 * 864e5).toISOString().slice(0, 10);
  const xs = sorted.filter((t) => t.cat === key && t.amount < 0 && t.date >= from).map((t) => -t.amount).sort((a, b) => a - b);
  if (xs.length < 3) return null;
  const mid = xs[Math.floor(xs.length / 2)];
  return Math.max(5, Math.round(mid / 5) * 5);
}

/** Whole dollars, the way he'd say it ("$1,895"). */
export const $ = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function dayWord(iso: string, today: string): string {
  const n = Math.round((Date.parse(iso) - Date.parse(today)) / 864e5);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  const d = new Date(Date.parse(iso + "T12:00:00Z"));
  if (n > 1 && n < 7) return WD[d.getUTCDay()];
  return n >= 7 && n < 14 ? `${WD[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${d.getUTCDate()}` : `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "is" or "are": "the tickets are", "the adventure is". */
const be = (what: string) => (/\band\b|s$/.test(what) && !/(ss|us|is)$/.test(what) ? "are" : "is");

export function affordAnswer(q: AffordQ, v: MoneyView | null): { text: string; verdict: Verdict; askFor?: AffordQ } {
  if (!v || (!v.rows.length && !v.pp)) return { verdict: "none", text: "I don't have your budget on this phone yet. Ask Claude, or turn on Money in Settings → Coming later." };
  const env = envelopeFor(q.kind, v.rows);
  const pay = v.pp;
  const payday = pay ? dayWord(pay.next.start, v.day) : "";
  const freeLine = pay ? `${$(Math.max(0, pay.left))} is free until payday ${payday}, after bills.` : "";
  const envLine = env ? `${env.name} has ${$(Math.max(0, env.left))} left this month.` : "";
  const stale = v.quiet ? ` ${v.quiet}, so this may be off.` : v.newest && Date.parse(v.day) - Date.parse(v.newest) > 5 * 864e5 ? ` The bank copy is from ${dayWord(v.newest, v.day)}, so this may be off.` : "";

  let amount = q.amount, usual = "";
  if (amount == null && (q.kind === "dining" || q.kind === "coffee") && v.typical) { amount = v.typical; usual = `Your usual is about ${$(v.typical)}. `; }
  if (amount == null) {
    const what = q.what === "it" ? "it" : `the ${q.what}`;
    return { verdict: "ask", askFor: q, text: `How much ${q.what === "it" ? "is" : be(q.what)} ${what}, all in? ${[envLine, freeLine].filter(Boolean).join(" ")}${stale}`.trim() };
  }
  const late = v.late.length ? ` One thing first: ${v.late.map((b) => `${b.name} (${$(b.amount)})`).join(" and ")} ${v.late.length > 1 ? "are" : "is"} still unpaid.` : "";
  const afterPay = pay ? pay.left - amount : null;
  const E = env ? env.left : null;

  if (pay && afterPay! < 0) {
    const nxt = pay.next.left >= amount ? ` It fits the next paycheck (${payday}), with about ${$(pay.next.left - amount)} to spare.` : "";
    return { verdict: "no", text: `${usual}Not this paycheck. ${freeLine.replace("is free", "is all that's free")} ${q.what === "it" ? "This is" : `${cap(q.what)} ${be(q.what)}`} ${$(amount)}.${nxt}${stale}` };
  }
  if (E != null && amount <= E) {
    return { verdict: "yes", text: `${usual}Yes. ${env!.name} has ${$(E)} left this month; ${$(E - amount)} after this.${pay ? ` ${$(afterPay!)} stays free until payday ${payday}.` : ""}${late}${stale}` };
  }
  if (E != null && pay) {
    return { verdict: "tight", text: `${usual}It fits this paycheck, not the ${env!.name} bucket (${$(Math.max(0, E))} left there). You'd still have ${$(afterPay!)} free until payday ${payday}.${late}${stale}` };
  }
  if (pay) return { verdict: "yes", text: `${usual}Yes. ${freeLine} ${$(afterPay!)} after this.${late}${stale}` };
  if (E != null) return { verdict: "no", text: `${usual}${env!.name} only has ${$(Math.max(0, E))} left this month.${stale}` };
  return { verdict: "none", text: "I can't see this paycheck yet. Ask Claude?" };
}
