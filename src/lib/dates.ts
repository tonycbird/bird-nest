/* Dates to remember (Dec 26, X5): birthdays and anniversaries, told once ("dad's birthday is March 3"). A week ahead they
   come up on Today (time to get a card), and again on the day, each until he taps it away. One saved row each ("date:<id>"). */
import { itemStore, newId, type Item } from "./items";
import { addDays, today as todayKey } from "./time";
import { WEEKDAY, dowOf } from "./week";
import type { Buzz } from "./push";

export interface KeptDate extends Item { who: string; what: string; md: string; year?: number | null; made: number; seen?: string[] } // seen: "2027:week", "2027:day"
export const dateStore = itemStore<KeptDate>("date");
export const useDates = () => dateStore.use();
export const LEAD = 7;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dayIn = (md: string, y: number) => `${y}-${md === "02-29" && !leap(y) ? "02-28" : md}`;
export const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** The next one on or after today: the day, how many days off, and which birthday or anniversary it is (when he said the year). */
export function nextOf(d: Pick<KeptDate, "md" | "year">, today: string): { day: string; days: number; nth: number | null } {
  let y = +today.slice(0, 4);
  if (dayIn(d.md, y) < today) y++;
  const day = dayIn(d.md, y);
  return { day, days: gap(today, day), nth: d.year && d.year < y ? y - d.year : null };
}
export const nameOf = (d: Pick<KeptDate, "who" | "what">) => (d.who ? `${d.who}${/^your?$/i.test(d.who) ? "r" : /s$/i.test(d.who) ? "'" : "'s"} ${d.what}` : `Your ${d.what}`);
export const mdWord = (md: string) => `${MON[+md.slice(0, 2) - 1]} ${+md.slice(3)}`;
export const whenIn = (n: { day: string; days: number }): string => (n.days === 0 ? "today" : n.days === 1 ? "tomorrow" : n.days < 7 ? WEEKDAY[dowOf(n.day)] : n.days === 7 ? `next ${WEEKDAY[dowOf(n.day)]}` : mdWord(n.day.slice(5)));
const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
export function sayDate(d: KeptDate, today: string): string {
  const n = nextOf(d, today);
  const extra = n.nth ? (/birthday/i.test(d.what) ? ` ${d.who || "You"} ${d.who ? "turns" : "turn"} ${n.nth}.` : ` Your ${ord(n.nth)}.`.replace(/^ Your/, d.who ? " The" : " Your")) : "";
  return `${nameOf(d)} is ${n.days === 0 ? "today" : n.days === 1 ? "tomorrow" : `${mdWord(d.md)}, ${n.days < 14 ? `${n.days} days away` : n.days < 60 ? `${Math.round(n.days / 7)} weeks away` : `${Math.round(n.days / 30)} months away`}`}.${extra}`;
}

/** The ones to show now: from a week ahead until he taps it away, and again on the day. Soonest first. */
export interface Up { d: KeptDate; day: string; days: number; nth: number | null; key: string }
export function comingUp(all: KeptDate[], today: string): Up[] {
  return all.map((d) => { const n = nextOf(d, today); return { d, ...n, key: `${n.day.slice(0, 4)}:${n.days === 0 ? "day" : "week"}` }; })
    .filter((x) => x.days <= LEAD && !(x.d.seen ?? []).includes(x.key)).sort((a, b) => a.days - b.days || a.d.made - b.d.made);
}
export async function seenDate(id: string, key: string): Promise<() => Promise<void>> {
  const d = await dateStore.get(id);
  return d ? dateStore.save({ ...d, seen: [...(d.seen ?? []).slice(-6), key] }) : async () => undefined;
}
export function dateBuzzes(all: KeptDate[], today: string, now: number): Buzz[] {
  const out: Buzz[] = [];
  for (const d of all) {
    const n = nextOf(d, today);
    for (const [k, day, title, body] of [
      ["week", addDays(n.day, -LEAD), `${nameOf(d)} is next ${WEEKDAY[dowOf(n.day)]}`, "A week to get a card or make a plan."],
      ["day", n.day, `${nameOf(d)} is today`, n.nth && /birthday/i.test(d.what) ? `${d.who || "You"} ${d.who ? "turns" : "turn"} ${n.nth}.` : "Don't let it slip by."],
    ] as const) {
      const at = new Date(`${day}T08:00:00`).getTime();
      if (at <= now || gap(today, day) > 7 || (d.seen ?? []).includes(`${n.day.slice(0, 4)}:${k}`)) continue;
      out.push({ id: `dates:${d.id}:${n.day}:${k}`.slice(0, 64), at, title: title.slice(0, 58), body, tag: `d${d.id}`.slice(0, 40), url: "/?open=today", ttl: 3600 });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 8);
}

/* ---------- words ---------- */
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DAY = `(?:(${MONTH})\\.? (?:the )?(\\d{1,2})(?:st|nd|rd|th)?|(?:the )?(\\d{1,2})(?:st|nd|rd|th)? of (${MONTH})|(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?)(?:,? (?:of )?((?:19|20)\\d{2}))?`;
const WHAT = "(birthday|bday|b-day|birth day|anniversary|wedding anniversary|work anniversary|baptism|due date|graduation|spiritual birthday|adoption day|gotcha day)";
const capName = (s: string) => s.split(" ").map((w) => (/^(and|of|the)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
const BARE_S = /\b((?:grand)?(?:dad|mom|mother|father|son|daughter)|(?:grand)?(?:ma|pa)|wife|husband|brother|sister|aunt|uncle|cousin|niece|nephew|baby|\w+y)s$/i; // dictation drops the apostrophe: "dads birthday"
function read(m: (string | undefined)[], i: number): { md: string; year: number | null } | null {
  const mo = m[i] ?? m[i + 3], d = m[i + 1] ?? m[i + 2];
  const mm = mo ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(mo.slice(0, 3).toLowerCase()) / 3 + 1 : +(m[i + 4] ?? 0), dd = +(d ?? m[i + 5] ?? 0);
  if (!(mm >= 1 && mm <= 12) || !(dd >= 1 && dd <= [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1])) return null;
  const y = m[i + 7] ? +m[i + 7]! : m[i + 6] ? (m[i + 6]!.length === 2 ? (+m[i + 6]! > 40 ? 1900 : 2000) + +m[i + 6]! : +m[i + 6]!) : null;
  return { md: `${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`, year: y };
}
/** "Dad's birthday is March 3", "our anniversary is June 14, 2022", "Abby was born May 5 1998". */
export function dateSaid(said: string): Omit<KeptDate, "id" | "made"> | null {
  const t = said.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "").replace(/^(?:(?:please|hey perch|perch)[, ]+)*(?:remember|note|add|save|don'?t forget)(?: that|:)?\s+/i, "");
  if (/\?$/.test(t)) return null;
  const tidyWho = (w: string) => { const x = w.replace(/^(?:my|our|the)\s+/i, "").replace(/'s?$/, "").replace(BARE_S, "$1").trim(); return /^(?:my|our|mine|i)?$/i.test(w.trim()) ? "" : capName(x); };
  const tidyWhat = (w: string) => (/^(bday|b-day|birth day)$/i.test(w) ? "birthday" : w.toLowerCase());
  let m = new RegExp(`^(.{0,40}?)\\s*\\b${WHAT}(?: (?:is|=|was|falls)| ?:)? (?:on )?${DAY}$`, "i").exec(t);
  if (m) { const d = read(m as unknown as string[], 3); return d && m[1].split(" ").length <= 5 ? { who: tidyWho(m[1]), what: tidyWhat(m[2]), ...d } : null; }
  m = new RegExp(`^(.{2,30}?) (?:was|were) born (?:on )?${DAY}$`, "i").exec(t);
  if (m) { const d = read(m as unknown as string[], 2); return d ? { who: /^i$/i.test(m[1]) ? "" : tidyWho(m[1]), what: "birthday", ...d } : null; }
  m = new RegExp(`^(?:we|we were|we got|abby and i|abby and i got) (?:got )?married (?:on )?${DAY}$`, "i").exec(t);
  if (m) { const d = read(m as unknown as string[], 1); return d ? { who: "", what: "anniversary", ...d } : null; }
  return null;
}
/** The one he's asking about: "dad's birthday", "when's our anniversary". */
export function dateNamed(q: string, all: KeptDate[]): KeptDate | null {
  const s = q.toLowerCase().replace(/[‘’]/g, "'");
  const what = /\b(birthday|bday|b-day|anniversary|baptism|due date|graduation|gotcha day)\b/.exec(s)?.[1].replace(/^b-?day$/, "birthday");
  const of = all.filter((d) => !what || d.what.includes(what));
  const who = of.filter((d) => d.who && new RegExp(`\\b${d.who.toLowerCase().replace(/[^a-z0-9 ]/g, ".")}\\b`).test(s));
  if (who.length) return who.sort((a, b) => b.who.length - a.who.length)[0];
  return what && /\b(my|our)\b/.test(s) ? of.find((d) => !d.who) ?? null : null;
}
export async function keepDate(x: Omit<KeptDate, "id" | "made">): Promise<{ date: KeptDate; was: KeptDate | null; undo: () => Promise<void> }> {
  const was = (await dateStore.all()).find((d) => d.who.toLowerCase() === x.who.toLowerCase() && d.what === x.what) ?? null;
  const date: KeptDate = was ? { ...was, md: x.md, year: x.year ?? (was.md === x.md ? was.year : null) } : { ...x, id: newId(), made: Date.now() };
  return { date, was, undo: await dateStore.save(date) };
}
export const datesSoon = async (today = todayKey()) => comingUp(await dateStore.all(), today);
