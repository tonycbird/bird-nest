/* The day and the time in a sentence (Dec 29), found wherever he puts them. It reads the plain words hear.ts makes
   ("tomorrow I'm meeting TJ at 6:30 AM"), and says where they were, so what's left is the thing itself. Pure. */
import { addDays } from "./time";
import { dowOf } from "./week";
import { HOLIDAY, holidayOn } from "./holidays";
import { BOOKS } from "./hear";

const WD = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const DAYW = "(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const MONW = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
export type Part = "morning" | "afternoon" | "evening" | "night";
export interface DayHit { day: string; a: number; b: number; part: Part | null; next: boolean }
const p2 = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** The next one on or after today ("January 5", said in December, is next year's). */
export function dateOn(mo: number, d: number, today: string, year?: number): string | null {
  if (mo < 0 || mo > 11 || d < 1) return null;
  let y = year ?? +today.slice(0, 4);
  if (d > lastDay(y, mo) && !(mo === 1 && d === 29)) return null;
  if (mo === 1 && d === 29) while (lastDay(y, 1) < 29) y++;
  let k = `${y}-${p2(mo + 1)}-${p2(d)}`;
  if (!year && k < today) k = `${y + 1}-${p2(mo + 1)}-${p2(d)}`;
  return k;
}
/** "Friday" is the coming one (today counts); "next Friday" is the one in next week, weeks starting Monday. */
export function weekdayOn(w: string, today: string, next = false): string {
  const d = WD.findIndex((x) => x.startsWith(w.toLowerCase().slice(0, 3))), now = dowOf(today);
  if (!next) return addDays(today, (d - now + 7) % 7);
  const monday = addDays(today, 7 - ((now + 6) % 7)); // next week's Monday
  return addDays(monday, (d + 6) % 7);
}
const PARTW = "(?:\\s+(?:in\\s+the\\s+)?(morning|afternoon|evening|night))?";
/** "Monday and Wednesday", said on a Tuesday: a list of days goes forward, so that's next week's Wednesday, not tomorrow (Dec 30). */
export function inOrder(days: string[], today: string): string[] {
  let last = "";
  return days.map((d) => {
    let at = dayIn(d, today)?.day ?? "", w = d;
    // It comes after the one before it. And "Tuesday and Thursday", said on a Tuesday, is next week's.
    if ((last && at && at <= last) || (at === today && /(?:mon|tues|wednes|thurs|fri|satur|sun)day/i.test(d))) { const n = /^(?:next|this)\b/i.test(d) ? "" : dayIn(`next ${d}`, today)?.day ?? ""; if (n > last) { at = n; w = `next ${d}`; } }
    if (at) last = at; return w;
  });
}
/** Notes that are read again next month: "he's having surgery Thursday" → "…Thursday, Dec 31". A day that comes every week stays as he said it. */
export function datedNote(text: string, today: string): string {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const say = (n: number) => { const d = new Date(Date.parse(`${today}T12:00:00Z`) + n * 864e5); return { d, s: `${MON[d.getUTCMonth()]} ${d.getUTCDate()}` }; }, now = new Date(`${today}T12:00:00Z`).getUTCDay();
  return text.replace(/\b(today|tonight|tomorrow|yesterday)\b/gi, (w) => { const n = /^tom/i.test(w) ? 1 : /^y/i.test(w) ? -1 : 0, x = say(n); return `${WD[x.d.getUTCDay()]}${/^tonight/i.test(w) ? " night" : ""}, ${x.s}`; })
    .replace(/\b(every|each|on)?\s*\b(this|next|last)?\s*\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b(?!s|,\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\s+(?:school|night football))/gi, (w: string, a: string | undefined, b: string | undefined, c: string, at: number, all: string) => {
      if (/^(?:every|each)$/i.test(a ?? "")) return w;
      const k = WD.findIndex((x) => x.toLowerCase() === c.toLowerCase()), gap = (k - now + 7) % 7, before = all.slice(0, at).split(/[.;,]\s/).at(-1)!;
      if (!gap && !b) return w; // said on that very day: today, or a week from now
      const past = /^last$/i.test(b ?? "") || (!b && /\b(?:was|were|had|came|got|went|died|fell|broke|lost|happened|found|did|began|left|[a-z]{2,}ed)\b/i.test(before) && !/\b(?:is|are|has|have|will|gets?|goes|starts?|scheduled|supposed|need(?:s|ed)?)\b|'(?:s|re|ll)\b/i.test(before));
      const next = /^next$/i.test(b ?? "") ? dayIn(`next ${c}`, today)?.day : null, n = past ? gap - 7 : next ? Math.round((Date.parse(next) - Date.parse(today)) / 864e5) : gap || 7;
      return `${/^\s/.test(w) ? " " : ""}${a ? `${a} ` : ""}${WD[k]}, ${say(n).s}`;
    });
}
/** The day he said, or null. A dated one ("January 5") beats a weekday beats nothing. */
export function dayIn(t: string, today: string): DayHit | null {
  const hit = (m: RegExpExecArray, day: string | null, part?: string, next = false): DayHit | null => (day ? { day, a: m.index, b: m.index + m[0].length, part: (part?.toLowerCase() as Part) ?? null, next } : null);
  let m = new RegExp(`\\b(?:on\\s+|for\\s+)?(${MONW})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d\\d))?\\b(?![:\\d])${PARTW}`, "i").exec(t);
  if (m) { const h = hit(m, dateOn(MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], today, m[3] ? +m[3] : undefined), m[4]); if (h) return h; }
  m = new RegExp(`\\b(?:on\\s+|for\\s+)?(?<![\\d/])(1[0-2]|0?[1-9])/(3[01]|[12]\\d|0?[1-9])(?:/(\\d{2}|\\d{4}))?(?![\\d/])${PARTW}`, "i").exec(t);
  if (m) { const h = hit(m, dateOn(+m[1] - 1, +m[2], today, m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined), m[4]); if (h) return h; }
  m = new RegExp(`\\b(?:on\\s+|for\\s+)?the\\s+(3[01]|[12]?\\d)(?:st|nd|rd|th)\\b(?!\\s+(?:floor|street|st|avenue|ave|grade|hole|time|one|of|draft|page|row|step|inning|quarter|period|graders?|anniversary|birthday))${PARTW}`, "i").exec(t);
  if (m) {
    const d = +m[1]; let y = +today.slice(0, 4), mo = +today.slice(5, 7) - 1;
    if (d < +today.slice(8) || d > lastDay(y, mo)) { mo++; if (mo > 11) { mo = 0; y++; } }
    const h = hit(m, d >= 1 && d <= lastDay(y, mo) ? `${y}-${p2(mo + 1)}-${p2(d)}` : null, m[2]); if (h) return h;
  }
  m = /\b(tonight|today|this\s+(morning|afternoon|evening))\b(?!'s?\s)/i.exec(t);
  if (m) return hit(m, today, /tonight/i.test(m[1]) ? "night" : m[2]);
  m = /\b(?:for\s+)?tomorrow(?:\s+(?:in\s+the\s+)?(morning|afternoon|evening|night))?\b(?!')/i.exec(t);
  if (m) return hit(m, addDays(today, 1), m[1]);
  // "sat" and "sun" alone are words too: a short name needs "on", "this" or "next", or to be the whole word.
  m = new RegExp(`\\b(?:(on|this|next|for|last)\\s+)?((?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:mon|tues?|weds?|thurs?|thur?|fri)(?=\\s|$|,)|(?<=\\b(?:on|this|next|for)\\s)(?:sat|sun))\\b(?!'|s\\b)${PARTW}`, "i").exec(t);
  if (m && !/^last$/i.test(m[1] ?? "")) return hit(m, weekdayOn(m[2], today, /^next$/i.test(m[1] ?? "")), m[3], /^next$/i.test(m[1] ?? ""));
  // "tomorrow's meeting is at 3", "Friday's lunch with Marty": still says when.
  m = new RegExp(`\\b(tomorrow|tonight|today|(?:sun|mon|tues|wednes|thurs|fri|satur)day)'s\\b`, "i").exec(t);
  if (m) return hit(m, /^tom/i.test(m[1]) ? addDays(today, 1) : /^to/i.test(m[1]) ? today : weekdayOn(m[1], today), /tonight/i.test(m[1]) ? "night" : undefined);
  // "New Year's Eve party at Aaron's at 8": the day it is, and the name stays.
  m = new RegExp(`\\b(?:(on|for|this)\\s+)?(${HOLIDAY})(?=\\s+(?:party|dinner|lunch|breakfast|brunch|service|play|program|dance|event|potluck|concert|parade|get[- ]together|bonfire|barbecue|bbq|cookout)\\b|\\s*(?:$|[,.;]|at\\b|with\\b|from\\b|\\d))`, "i").exec(t);
  if (m) { const day = holidayOn(m[2], today); if (day) return m[1] ? hit(m, day) : { day, a: m.index, b: m.index, part: null, next: false }; }
  return null;
}

/* ---------- times ---------- */
export interface Clock { h: number; m: number; ap: "am" | "pm" | null }
export interface TimeHit { start: Clock; end: Clock | null; a: number; b: number }
const T = "(noon|midnight|(?:1[0-2]|0?[1-9]|1[3-9]|2[0-3])(?::[0-5]\\d)?(?:\\s?(?:am|pm|a\\.m\\.?|p\\.m\\.?)|[ap])?(?![a-z0-9]))"; // "6a" yes, "6 a meeting" no
/** "6:30 PM", "7a", "noon" → its parts. */
export function parseClock(w: string): Clock {
  if (/^noon$/i.test(w)) return { h: 12, m: 0, ap: "pm" };
  if (/^midnight$/i.test(w)) return { h: 12, m: 0, ap: "am" };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])?/i.exec(w)!;
  return { h: +m[1], m: m[2] ? +m[2] : 0, ap: m[3] ? (/a/i.test(m[3]) ? "am" : "pm") : null };
}
/* A number that counts things isn't a time. */
const COUNTS = /^\s*(?:%|percent|dollars?|bucks|people|guys|men|women|kids|hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?|miles?|feet|foot|ft|inch(?:es)?|in\.|lbs?|pounds?|gallons?|bags?|boxes|packs?|sheets?|x\s?\d|by\s\d|of\s(?!us\b)|or more|more|chairs|tables|doors|windows|rooms|bathrooms|pieces|things|loads|trips|times|percent|st\b|nd\b|rd\b|th\b|[-/]\d)/i;
const COUNTED = new RegExp(`\\b(?:${BOOKS}|chapters?|ch|verses?|pages?|pp|lessons?|units?|questions?|numbers?|rooms?|sections?|weeks?|days?|grades?|ages?|parts?|steps?|items?|sizes?)\\.?\\s+$`, "i"); // "Romans 1 through 8", "pages 20 to 24"
/** The time he said, or null: "from 9 to 11", "at 6:30 AM", "noon", "Sunday 7". */
export function timeIn(t: string, day?: DayHit | null): TimeHit | null {
  const okH = (c: Clock) => !(c.ap && (c.h < 1 || c.h > 12)) && c.h <= 23;
  // A stretch: "from 9 to 11:30", "5-8 PM", "between 2 PM and 4 PM"
  const R = new RegExp(`(?<![\\w:/.$#-])(?:(from|between)\\s+)?${T}\\s*(-|–|—|to|until|till|til|through|and)\\s*${T}(?![\\w:/%-])`, "gi");
  let m: RegExpExecArray | null;
  while ((m = R.exec(t))) {
    const a = parseClock(m[2]), b = parseClock(m[4]);
    if (/^and$/i.test(m[3]) && !/^between$/i.test(m[1] ?? "")) continue;
    if (!okH(a) || !okH(b) || COUNTS.test(t.slice(m.index + m[0].length)) || (!m[1] && COUNTED.test(t.slice(0, m.index)))) continue;
    if (m[1] || a.ap || b.ap || /:|noon|midnight/i.test(m[2] + m[4]) || day) return { start: a, end: b, a: m.index, b: m.index + m[0].length };
  }
  const O = new RegExp(`(?<![\\w:/.$#-])(?:(at|@|by|around|from|starting at|starts at|starting|starts|for|(?<=\\b(?:moved|changed|pushed|switched|rescheduled|bumped)(?: back| up| out)? )to)\\s+)?${T}(?![\\w:/%]|-\\d)`, "gi");
  let best: { x: TimeHit; score: number } | null = null;
  while ((m = O.exec(t))) {
    const c = parseClock(m[2]), b = m.index + m[0].length, after = t.slice(b), before = t.slice(0, m.index), colon = /:/.test(m[2]);
    if (!okH(c)) continue;
    const led = !!m[1] && !/^for$/i.test(m[1]), touch = !!day && ((m.index >= day.b && /^[\s,]*$/.test(t.slice(day.b, m.index))) || (day.a >= b && /^[\s,]*$/.test(t.slice(b, day.a))));
    const named = /noon|midnight/i.test(m[2]);
    if (!c.ap && !colon && !named && (COUNTS.test(after) || /\b(?:room|chapter|verse|page|number|unit|apt|suite|code|size|grade|section|day|week|step|item|psalms?|romans|john|luke|mark|matthew|corinthians|acts)\s+$/i.test(before) || (/^\s+[A-Z]/.test(after) && !led))) continue;
    if (/^for$/i.test(m[1] ?? "") && !c.ap && !colon && !named) continue; // "for 2" is how many
    const score = (c.ap || named ? 3 : 0) + (colon ? 2 : 0) + (led ? 2 : 0) + (touch ? 1.5 : 0) + (/^\s*(?:$|[,.;!?])/.test(after) ? 0.3 : 0);
    if (score < 1.4) continue;
    if (!best || score > best.score) best = { x: { start: c, end: null, a: m.index, b }, score };
  }
  return best?.x ?? null;
}
/** "for an hour", "for about 2 hours", "for an hour and a half" → minutes. */
const NUMW: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, half: 0.5, "a couple": 2, "a couple of": 2, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty five": 45, "forty-five": 45 };
export function lengthIn(t: string): { mins: number; a: number; b: number } | null {
  const m = /\b(?:for\s+)(?:about\s+|around\s+|maybe\s+|like\s+)?(half\s+an?\s+hour|(an?|one|two|three|four|five|six|seven|eight|a couple of|a couple|ten|fifteen|twenty|thirty|forty[ -]five|forty|\d{1,3}(?:\.\d)?)\s+(hours?|hrs?|minutes?|mins?)(\s+and\s+a\s+half)?)\b/i.exec(t);
  if (!m) return null;
  const mins = /^half/i.test(m[1]) ? 30 : Math.round((/^\d/.test(m[2]) ? +m[2] : NUMW[m[2].toLowerCase()] ?? 0) * (/^h/i.test(m[3]) ? 60 : 1) + (m[4] ? 30 : 0));
  return mins >= 5 && mins <= 14 * 60 ? { mins, a: m.index, b: m.index + m[0].length } : null;
}
export const cutAt = (t: string, a: number, b: number) => (t.slice(0, a) + " " + t.slice(b)).replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").replace(/,\s*,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "");

/* ---------- morning or night, when he didn't say ---------- */
const AMISH = /\b(?:breakfast|sunrise|devotions?|devotional|quiet time|gym|workout|men'?s breakfast|wake|waking|alarm|get up|getting up|brunch|unlock|open(?:ing)? (?:up|the (?:church|building|doors?))|be at (?:work|the church|church|the shop)|flight|surgery|salt the|plow|shovel|leave|head out|get going|wake me)\b/i;
const PMISH = /\b(?:new year'?s eve|christmas eve|halloween|trick or treat|dinner|supper|date night|party|concerts?|movies?|drinks|rehearsal|practice|game night|youth|lock ?up|locking up|close ?up|small group|home group|life group|bible study|wind ?down|bonfire|fireworks|recital|worship night|prayer night|bedtime|in bed|to bed|reservations?|babysit(?:ter|ting)?|on call|tonight)\b/i;
const COFFEE = /\b(?:coffee|java|starbucks|dutch bros)\b/i, NOONISH = /\blunch\b/i;
/** "Waking up at 5", "devotions at 6": never tonight. */
export const isMorningThing = (t: string) => /\b(?:wak(?:e|ing)|alarm|get(?:ting)? up|devotions?|devotional|quiet time|sunrise|breakfast)\b/i.test(t);
/** Minutes after midnight, and whether that half of the day was a guess worth showing him. */
export function clockMins(c: Clock, title: string, part: Part | null = null, near?: number): { min: number; guess: boolean } {
  if (c.h > 12) return { min: c.h * 60 + c.m, guess: false };
  const base = (c.h % 12) * 60 + c.m, am = base, pm = base + 720;
  if (c.ap) return { min: c.ap === "am" ? am : pm, guess: false };
  if (part === "morning") return { min: am, guess: false };
  if (part === "afternoon" || part === "evening" || (part === "night" && c.h >= 4)) return { min: pm, guess: false };
  if (/\b(?:wak(?:e|ing) (?:me )?up|get(?:ting)? up|alarm)\b/i.test(title) && c.h >= 3 && c.h <= 11) return { min: am, guess: false }; // "start waking up at 4:30"
  if (near != null) return { min: Math.abs(am - near) <= Math.abs(pm - near) ? am : pm, guess: true };
  // "Set up at 6" is early on a Sunday, after work any other day.
  if (/\bset(?:ting)? ?up\b/i.test(title) && !PMISH.test(title)) return { min: c.h >= 7 && c.h <= 11 ? am : c.h >= 5 && c.h <= 6 && /\b(?:sun(?:day)?|service|church)\b/i.test(title) ? am : pm, guess: c.h >= 5 && c.h <= 8 };
  if (AMISH.test(title)) return { min: c.h >= 5 && c.h <= 11 ? am : pm, guess: c.h === 4 || (c.h <= 6 && c.h >= 5 && /gym|workout|leave|head out/i.test(title)) };
  if (PMISH.test(title)) return { min: c.h === 12 ? 720 + c.m : pm, guess: c.h >= 10 && c.h <= 11 };
  if (NOONISH.test(title)) return { min: c.h >= 10 && c.h <= 11 ? am : pm, guess: c.h >= 4 && c.h <= 9 };
  if (COFFEE.test(title)) return { min: c.h >= 6 && c.h <= 11 ? am : pm, guess: c.h >= 5 && c.h <= 7 };
  // Nobody meets at 1 to 5 in the morning; 7 to 11 is morning; 6 could be either, so he sees it.
  return { min: c.h >= 7 && c.h <= 11 ? am : pm, guess: c.h >= 6 && c.h <= 8 };
}

/** "3 hours", "an hour and a half", "4 hours and 15 minutes", "two and a half hours" → minutes (0: not a length of time). */
export function minsSaid(x: string): number {
  const W: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, "half an": 0.5, "half a": 0.5 };
  const m = /^(half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|\d+(?:\.\d+)?)(\s+and a half)?\s*(hours?|hrs?|h|minutes?|mins?)(\s+and a half)?(?:\s*(?:and\s+)?(\d{1,2}|ten|fifteen|twenty|thirty|forty five|forty-five)\s*(?:minutes?|mins?))?$/i.exec(x.trim());
  if (!m) return 0;
  const n = (W[m[1].toLowerCase()] ?? +m[1]) + (m[2] || m[4] ? 0.5 : 0), more: Record<string, number> = { ten: 10, fifteen: 15, twenty: 20, thirty: 30, "forty five": 45, "forty-five": 45 };
  return Math.round(n * (/^h/i.test(m[3]) ? 60 : 1)) + (m[5] ? more[m[5].toLowerCase()] ?? +m[5] : 0);
}
