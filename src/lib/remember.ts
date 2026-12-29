/* Perch remembers (Dec 26, X1). He's in buildings and at jobs all week: filter sizes, where the shutoff is, whose
   extension is what. "Remember the PF furnace filter is 20x25x4", said once; "what size is the furnace filter?", asked
   any time after, answered on the phone with no signal. This file is the words (pure, for tests) and the store.
   Passwords, cards and Social Security numbers are never kept here: those belong in a password manager. */
import { addDays } from "./time";
import { itemStore, newId, type Item } from "./items";

export interface Fact extends Item { text: string; added: string; at: number; was?: string; photos?: string[] }
export const factStore = itemStore<Fact>("fact");
export const useFacts = () => factStore.use();

/* ---------- words ---------- */
const norm = (t: string) => t.replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const VERB = /^(call|text|email|message|buy|pick up|grab|get|pay|send|book|schedule|fix|repair|order|return|clean|finish|write|check|look into|mow|measure|go|drop off|bring|take|replace|install|paint|print|sign|submit|renew|cancel|clear|wash|vacuum|update|follow up|reply|ask|tell|meet|plan|read|prep|file|ship|sell|post|start|work on|set up|hang|patch|haul|deliver|invoice|pray|visit|salt|shovel|unlock|lock|turn|move|make|do|put|feed|walk)\b/i;
const LINK = /\b(is|are|was|were|has|have|had|uses?|takes?|needs?|costs?|lives?|likes?|loves?|hates?|goes|sits|belongs|opens|closes|means|equals|weighs|measures|fits|wants|prefers|works|runs|keeps?|left|parked|changed|replaced|moved|told|said|gave|paid|started|put|hid|stored)\b|[:=]|'s\b/i;
/** What makes a plain "X is Y" worth keeping rather than doing: a number, a place, or a thing people look up. */
const ATTR = /\b(code|combo|combination|size|sizes|number|numbers|name|names|color|colour|paint|brand|model|serial|address|phone|cell|extension|filter|filters|part|key|keys|wifi|wi-fi|network|hours|dimensions?|measurements?|wattage|voltage|breaker|shutoff|shut-off|valve|height|width|weight|tire|tires|oil|plate|vin|account rep|contact|vendor|supplier|plumber|electrician|dentist|doctor|pediatrician|mechanic|password hint)\b/i;
const PLACE = /^(in|on|at|behind|under|underneath|next to|beside|by|above|below|inside|outside|across|between|near|over|with|upstairs|downstairs)\b/i;
/** Trouble is something to do, not something to look up: "the gym door is broken". */
const TROUBLE = /\b(broken|broke|leaking|leaks|out|low|dirty|dead|stuck|empty|clogged|loose|missing|due|late|overdue|done|finished|ready|off|down|needed|cracked|flickering|frozen|burnt out|not working|gone|here|coming|cancell?ed|full|running late)\b/i;
const DAYISH = /\b(today|tonight|tomorrow|tmrw|yesterday|(?:sun|mon|tues?|wednes|thurs?|fri|satur)day|next week|this week|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2})\b/i;
/** Never kept in Perch. */
export const SECRET = /\b(pass ?words?|social security|ssn|(?:credit|debit) card|card number|cvv|routing number|(?:bank )?account number|pin number|driver'?s licen[cs]e number|passport number)\b/i;
/** Shown with its digits covered in the list (someone may be looking over his shoulder). */
export const isPrivate = (t: string) => /\b(code|codes|combo|combination|alarm|gate|keypad|lockbox|safe)\b/i.test(t) && /\d/.test(t);
export const covered = (t: string) => (isPrivate(t) ? t.replace(/\d/g, "•") : t);

/** What he wants kept, or null. `strong`: he said "remember"; else it only reads like a fact (Perch offers a way out). */
export function rememberOf(said: string): { text: string; strong: boolean } | null {
  const t = norm(said).replace(/[.!]+$/, "");
  if (!t || /\?$/.test(t) || t.length > 400) return null;
  const lead = /^(?:(?:please|hey perch|perch|can you|could you|ok|okay)[, ]+)*(remember(?: that|:|,)?|don'?t forget that|make a note(?: that| to self)?:?|note to self(?: that|:|,| -)?|note(?: that|:|,| -)?|fyi:?,?|for the record:?,?|keep in mind(?: that)?:?|jot (?:this )?down:?|write (?:this )?down:?|save this:?|remind yourself(?: that)?:?)\s+(.+)$/i.exec(t);
  if (lead) {
    const rest = lead[2].replace(/^that\s+/i, "").trim(), sure = !/^(?:note|remember|note to self)$/i.test(lead[1]);
    if (/^(to|me|when|how|the time)\b/i.test(rest) && !/^to (?:me|us)\b/i.test(rest)) return null; // "remember to call Dave" is a task
    if (VERB.test(rest) && !/^\w+ing\b/i.test(rest) && !/^(?:work|post|plan|file|paint|clean|print) \w+ (?:is|are|has|takes?|uses?)\b/i.test(rest)) return null; // "note to self: call Dave"
    if (sure || LINK.test(rest) || (/\d/.test(rest) && !DAYISH.test(rest))) return { text: cap(rest), strong: true };
    return null; // "remember milk"
  }
  // "I put the drill in the shed", "we left the ladder at the Smith house": where a thing is.
  if (/^(?:i|we) (?:just )?(?:put|left|parked|hid|stored|stashed|keep|kept) .*\b(?:in|on|at|behind|under|by|above|inside|next to|over|with)\b .+$/i.test(t) && t.split(" ").length <= 18 && !DAYISH.test(t.replace(/\b(?:today|tonight|yesterday)\b/gi, ""))) return { text: cap(t.replace(/^(i|we) just /i, "$1 ")), strong: false };
  // No "remember", but it only makes sense as one: "the furnace filter is 20x25x4", "the shutoff is behind the washer".
  const m = /^((?:the|my|our|a|an)?\s*[\w'&./-]+(?:\s+[\w'&./-]+){0,6}?)\s+(is|are|=|uses|takes|lives|sits)\s+(.+)$/i.exec(t);
  if (!m || t.split(" ").length > 22) return null;
  const [, subj, , val] = m;
  if (/^(i|i'm|it|its|it's|this|that|there|here|he|she|they|we|you|what|who|when|where|how|which|why|if|so|and|but|today|tomorrow|tonight|everything|everyone|nothing|something)\b/i.test(subj) || VERB.test(subj)) return null;
  if (TROUBLE.test(val.split(" ").slice(0, 4).join(" ")) || DAYISH.test(t) || /\bdue\b|\bgoing to\b|\bthe one thing\b|\bone thing\b|\bday off\b|\bpaid\b|\bon my\b/i.test(t)) return null;
  if (/^\$?\d+(?:\.\d{2})?(?: dollars| bucks)?$/.test(val) && !ATTR.test(subj)) return null; // "chase is 92": a bill
  if (PLACE.test(val) || (ATTR.test(subj) && /\S/.test(val)) || /\d/.test(val)) return { text: cap(t), strong: false };
  return null;
}

/** "today" said now means nothing in March: keep the date instead. */
export function fixDates(text: string, today: string): string {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = (k: string) => `${MON[+k.slice(5, 7) - 1]} ${+k.slice(8)}`;
  return text
    .replace(/\b(?:earlier today|today|this morning|this afternoon|tonight|just now)\b/gi, `on ${d(today)}`)
    .replace(/\byesterday\b/gi, `on ${d(addDays(today, -1))}`)
    .replace(/\btomorrow\b/gi, `on ${d(addDays(today, 1))}`)
    .replace(/\bon on\b/gi, "on");
}

/** His words back to him: "my dentist" → "your dentist", "I parked" → "you parked". */
export function mirror(t: string): string {
  const s = t.replace(/\bI am\b/g, "you are").replace(/\bI'm\b/g, "you're").replace(/\bI've\b/g, "you've").replace(/\bI was\b/g, "you were").replace(/\bI\b/g, "you")
    .replace(/\bmyself\b/gi, "yourself").replace(/\bmine\b/gi, "yours").replace(/\b(?:my|our)\b/gi, "your").replace(/\bme\b/g, "you").replace(/\bwe\b/gi, "you");
  return cap(s);
}

/* ---------- finding it again ---------- */
const STOP = new Set(("a an the my our your his her their is are was were be been do does did done have has had what whats what's which who whos who's whose when where wheres where's why how hows how's much many long big tall "
  + "of for to in on at with from by about and or it its this that these those there here i i'm we you me us he she they can could would should will tell remind show give know remember said say told ask find get got again please perch hey "
  + "need needs use uses used take takes go goes put keep kept last time one ones thing things any anything some no not so just like did i'd let's s t kind type sort right currently now called").split(" "));
/** Words that name the KIND of answer he wants; a fact often leaves them out ("the filter is 20x25x4" never says "size"). */
const SOFT: Record<string, string> = {};
for (const g of ["size sizes dimension dimensions measurement measurements measure", "number numbers phone cell extension ext digits", "code codes combo combination pin keypad", "name names", "color colour colors paint shade", "brand make maker model", "place spot location located", "price cost costs", "hours open close opens closes", "address", "date day birthday", "oil quart quarts"]) for (const w of g.split(" ")) SOFT[w] = g.split(" ")[0];
const stem = (w: string) => { const x = w.replace(/'s$/, "").replace(/s'$/, "s"); if (x.length <= 3) return x; return x.replace(/ies$/, "y").replace(/(?:sses)$/, "ss").replace(/([^aeiou])\1(?:ed|ing)$/, "$1").replace(/(?:ing|ed)$/, "").replace(/(?<=(?:sh|ch|x|z))es$/, "").replace(/(?<![su])s$/, "").replace(/e$/, ""); };
const split = (t: string) => norm(t).toLowerCase().replace(/(\d)\s*(?:by|x|×)\s*(?=\d)/g, "$1x").replace(/[^a-z0-9'./&-]+/g, " ").split(" ").map((w) => w.replace(/^[.'/-]+|[.'/-]+$/g, "")).filter(Boolean);
interface Terms { hard: string[]; soft: string[] }
export function terms(t: string): Terms {
  const hard: string[] = [], soft: string[] = [];
  for (const w of split(t)) {
    const b = w.replace(/'s$/, "");
    if (STOP.has(w) || STOP.has(b)) continue;
    if (SOFT[b]) { if (!soft.includes(SOFT[b])) soft.push(SOFT[b]); continue; }
    const s = stem(w);
    if (s && !hard.includes(s)) hard.push(s);
  }
  return { hard, soft };
}
/** One letter off (dictation, thumbs), for words long enough to be sure. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 3) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1 || (a.length === b.length && a.slice(i + 2) === b.slice(i + 2) && a[i] === b[i + 1] && a[i + 1] === b[i]);
}
export interface Hit<T> { it: T; score: number; full: boolean; hard: number }
/** The kept things his words point at, best first. `full`: every telling word was there. */
export function find<T extends { text: string; at?: number }>(q: string, facts: T[]): Hit<T>[] {
  const want = terms(q);
  if (!want.hard.length && !want.soft.length) return [];
  const got = facts.map((it) => {
    const have = split(it.text), hs = have.map(stem), softs = new Set(have.map((w) => SOFT[w.replace(/'s$/, "")]).filter(Boolean));
    const hard = want.hard.filter((w) => hs.some((h) => near(w, h))).length;
    const soft = want.soft.filter((w) => softs.has(w)).length;
    return { it, hard, soft, tight: hard / Math.max(1, terms(it.text).hard.length), full: want.hard.length > 0 && hard === want.hard.length };
  });
  const need = (n: number) => (n <= 2 ? n : Math.ceil(n * 0.66));
  let ok = got.filter((g) => (want.hard.length ? g.hard >= need(want.hard.length) : false));
  // "What's the gym code?": when some of them say "code", the others aren't it.
  if (want.soft.length && ok.some((g) => g.soft > 0)) ok = ok.filter((g) => g.soft > 0);
  // No telling words of its own ("what's the wifi code"): only soft ones, all of them there.
  if (!want.hard.length) ok = got.filter((g) => g.soft === want.soft.length);
  const best = Math.max(0, ...ok.map((g) => g.hard));
  return ok.filter((g) => g.hard === best).map((g) => ({ it: g.it, hard: g.hard, full: g.full, score: g.hard * 2 + g.soft + g.tight * 0.9 }))
    .sort((a, b) => b.score - a.score || (b.it.at ?? 0) - (a.it.at ?? 0));
}

/** What a fact is about: the words before "is" ("the PF furnace filter"). */
export function subject(t: string): string | null {
  const m = /^(.+?)\s+(?:is|are|was|were|uses|takes|lives|sits|has|=)\s+\S/i.exec(norm(t).replace(/^(?:that)\s+/i, "")) ?? /^(.+?)\s*[:=]\s*\S/.exec(norm(t));
  return m ? m[1] : null;
}
/** The same thing said again with a new answer: it replaces the old one instead of leaving two. */
export function sameSubject(text: string, facts: Fact[]): Fact | null {
  const s = subject(text);
  if (!s) return null;
  const key = (x: string) => { const w = terms(x); return [...w.hard, ...w.soft].sort().join(" "); };
  const k = key(s);
  if (!k) return null;
  return facts.find((f) => { const g = subject(f.text); return !!g && key(g) === k; }) ?? null;
}

/** "What do you know about the Smith house?", "tell me about the PF boiler" → the topic. */
export function aboutOf(said: string): string | null {
  const t = norm(said).replace(/[?.!]+$/, "");
  const m = /^(?:(?:hey )?perch[, ]+)?(?:what (?:do|did) (?:you|i) (?:know|remember|say|tell you|have) (?:about|on|for)|what(?:'s| is) there on|tell me (?:what you know )?about|anything (?:about|on|for)|look up|(?:show|give) me (?:what you have on|everything (?:about|on)))\s+(.+)$/i.exec(t);
  if (!m || DAYISH.test(m[1]) || /^(my day|today|the day|the week|my week)$/i.test(m[1])) return null;
  return m[1];
}
/** "Forget the gym code", "forget about the old filter size". */
export function forgetOf(said: string): string | null {
  const m = /^(?:please )?(?:forget|delete|erase|stop remembering)\s+(?:about\s+|that\s+|what i said about\s+|the (?:note|fact) (?:about|on)\s+)?(.+)$/i.exec(norm(said).replace(/[.!]+$/, ""));
  return m && !/^(it|that|this)$/i.test(m[1]) ? m[1] : null;
}
/** He's asking for a fact Perch would only know if he'd told it. */
export const factAsk = (said: string) => {
  const s = norm(said).toLowerCase();
  return /^(what|what's|whats|which|who|who's|whos|where|where's|wheres|how (?:big|wide|tall|long|many|much))\b/.test(s)
    && (ATTR.test(s) && /\b(size|number|code|combo|combination|extension|color|brand|model|filter|breaker|shutoff|valve|key|paint|wifi|serial|part|oil|tires?)\b/.test(s) || /^where(?:'s| is| are|s)? (?:did (?:i|we) (?:put|leave|park|store|hide)|the|my|our|do (?:i|we) keep)\b/.test(s))
    && !/\b(meeting|appointment|next|today|tomorrow|tonight|bill|budget)\b/.test(s);
};
/** "When did I last change the filters?" → the words to look for (in what he checked off, and what he told Perch). */
export function lastTimeOf(said: string): string | null {
  const m = /^(?:when(?:'s| was| is)? (?:did (?:i|we) (?:last )?|the last time (?:i|we) |(?:i|we) last )|how long (?:has it been|ago) (?:since|did) (?:i|we) (?:last )?)(.+)$/i.exec(norm(said).replace(/[?.!]+$/, ""));
  return m ? m[1].replace(/\b(last|most recently)\b/gi, "").trim() : null;
}

/* ---------- keeping it ---------- */
export async function remember(text: string, today: string): Promise<{ fact: Fact; before: Fact | null; undo: () => Promise<void> }> {
  const t = fixDates(cap(norm(text).replace(/[.!]+$/, "")), today);
  const all = await factStore.all();
  const same = all.find((f) => f.text.toLowerCase() === t.toLowerCase()) ?? sameSubject(t, all);
  const fact: Fact = same ? { ...same, text: t, added: today, at: Date.now(), ...(same.text.toLowerCase() === t.toLowerCase() ? {} : { was: same.text }) } : { id: newId(), text: t, added: today, at: Date.now() };
  const undo = await factStore.save(fact);
  return { fact, before: same && same.text.toLowerCase() !== t.toLowerCase() ? same : null, undo };
}
