/* Plans, the words (Dec 11). His words: "I would love to be a calendar person but I am not." Things never got on his
   calendar, so a plan said in Talk or in a dump goes there by itself: "coffee with Marty Friday 3:30 at Java",
   "dentist Thursday at 3", "lunch with Abby tomorrow at noon". A plan is a day + an appointment word or a person
   ("with Marty"), or anything he says is "on my calendar". "Call Dave tomorrow at 3" stays a task.
   Pure: no database, so it's easy to test. */
import { dayRef, resolveTime, saidTime, type Said } from "./talk-words";

export interface Plan {
  title: string;
  day: string;
  start: string | null; // "15:30"; null when he didn't say a time yet
  end: string | null;
  place: string | null;
  who: string | null;   // the person it's with ("Marty"), for "confirm with Marty?" the day before
}

/* Words that make it a plan with a time, not a to-do. */
export const APPT = /\b(appointment|appt|dentist|doctor|dr|orthodontist|optometrist|eye doctor|vet|check ?up|physical|haircut|meeting|mtg|coffee|java|lunch|breakfast|brunch|dinner|drinks|hangs?|hang out|date night|rehearsal|practice|game night|party|class|lecture|interview|walkthrough|walk-through|consult(?:ation)?|estimate|showing|tour|recital|concert|wedding|funeral|shower|bible study|small group|youth group|prayer meeting|counseling|conference|training|game)\b/i;
const WITH = /\b(?:with|w\/)\s+(?!me\b|you\b|it\b|that\b|this\b|them\b)(my\s+|the\s+)?([a-z][a-z'’-]+)/i; // "the Harpers" is a family: no one to text
const EXPLICIT = /\b(?:on|to|in(?:to)?)\s+(?:my|the)\s+calendar\b|^calendar[:,]?\s+/i;
/* Things to do, even with a time ("call Dave tomorrow at 3", "remind me to…"). */
const TODO = /^(?:(?:please\s+)?remind me|reminder|remember to|don'?t (?:let me )?forget to|i need to|i have to|need to|have to|gotta|call|text|email|e-mail|message|pay|buy|pick up|order|send|submit|finish|fix|clean|mow|print|sign|renew|cancel|return|move|push|shift|bump|reschedule|skip|drop)\b/i;
const LEAD = /^(?:(?:hey\s+)?perch[, ]+)?(?:(?:please\s+)?(?:add|put|schedule|book|calendar)[:,]?\s+)?(?:(?:i|we)\s+(?:have|got|'ve got|have got|'ve)\s+|i'?ve got\s+|there'?s\s+|there is\s+|going to\s+|gonna\s+|(?:i'?m|we'?re)\s+(?:having|doing|going to|meeting)\s+)?(?:(?:a|an|my|our)\s+)?/i;
const NIGHT = /\b(dinner|party|date night|rehearsal|game night|concert|drinks|tonight|evening|wedding|recital)\b/i;
const LONG = /\b(dinner|party|wedding|concert|game|conference|training|recital|funeral)\b/i;
const RANGE = /(?:^|\s)(?:from\s+)?(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|am|pm|a|p)?)\s*(?:-|–|—|to|till|until)\s*(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?|am|pm|a|p)?)(?=\s|$)/i;

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const capWords = (s: string) => (s === s.toLowerCase() ? s.replace(/\b([a-z])/g, (c) => c.toUpperCase()) : s);
const capName = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);

/** The time he said, near the middle of the day unless the plan is an evening one ("dinner at 7" is 7 PM). */
function timeOf(t: Said, night: boolean): number { return resolveTime(t, 13 * 60, night); }
function parseOne(s: string): Said | null { return saidTime(s.trim())?.t ?? null; }

/** Is this a plan for his calendar? The plan, or null (then it's a task, a question, or something else). */
export function planOf(raw: string, today: string): Plan | null {
  const said = raw.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  if (!said || /\?$/.test(said)) return null;
  // A plan is one short line. A long one is a list or a story (Dec 14: "…breakfast sausages… tomorrow" was taken for a plan).
  if (said.split(/\s+/).length > 20 || (said.match(/[.;!]\s+\S/g) || []).length >= 2) return null;
  // "Lunch is at noon tomorrow", "the meeting will be at 3 Friday": the plan is "Lunch", not "Lunch is" (Dec 26).
  const joined = said.replace(/^(.{2,60}?)(?:\s+(?:is|are|will be|starts|begins)|'s)\s+(?=(?:at|on|in|this|next|tomorrow|today|tonight|noon|\d|(?:sun|mon|tue|wed|thu|fri|sat)))/i, "$1 ");
  if (joined !== said) return planOf(joined, today);
  const explicit = EXPLICIT.test(said);
  if (!explicit && TODO.test(said)) return null;
  const d = dayRef(said.toLowerCase(), today);
  if (!d.day) { const md = monthDay(said.toLowerCase(), today); if (md) Object.assign(d, md); }
  if (!d.day) return null;
  // Keep his capitals: cut the same day words out of the original.
  let rest = cutLike(said, said.toLowerCase(), d.rest);
  const night = d.night || NIGHT.test(said);
  let start: number | null = null, end: number | null = null;
  const r = RANGE.exec(rest);
  if (r) {
    const a = parseOne(r[1]), b = parseOne(r[2]);
    if (a && b) {
      const pm = b.ap === "pm" || (b.ap == null && night);
      start = timeOf(a.ap ? a : { ...a, ap: pm ? "pm" : null }, night);
      end = timeOf(b, night || start >= 12 * 60);
      if (end <= start) end = start + 60;
      rest = (rest.slice(0, r.index) + " " + rest.slice(r.index + r[0].length)).replace(/\s+/g, " ").trim();
    }
  }
  if (start == null) {
    const t = saidTime(rest);
    if (t) { start = timeOf(t.t, night); rest = t.rest; }
  }
  if (start != null && end == null) end = start + (LONG.test(said) ? 120 : 60);
  // "… at Java", "… at the Harpers'": the place (a time was taken out already).
  let place: string | null = null;
  const at = /\s(?:at|@)\s+(?!\d)(.+)$/i.exec(" " + rest);
  if (at) { place = capWords(at[1].replace(/[,.]+$/, "").trim()); rest = (" " + rest).slice(0, at.index).trim(); }
  rest = rest.replace(/\s+(?:on|to|in(?:to)?)\s+(?:my|the)\s+calendar\b/i, "").replace(/^calendar[:,]?\s+/i, "");
  let title = rest.replace(LEAD, "").replace(/\s+(?:on|at|for)$/i, "").replace(/[,.]+$/, "").trim();
  if (!title) return null;
  const w = WITH.exec(title);
  const who = w && !/^the/i.test(w[1] ?? "") ? capName(w[2].replace(/'s$/, "")) : null;
  if (!explicit && !APPT.test(title) && !w) return null;
  if (w && !/^(?:guys|team|family|kids|boys|girls|youth|elders|staff|neighbors|crew|group|ladies|men|women|board|band|couple|parents|pastors?|leaders?)$/i.test(w[2])) title = title.slice(0, w.index) + title.slice(w.index).replace(w[2], capName(w[2]));
  title = title.replace(/\b(abby|abigail|marty|mom|dad)\b/gi, (m) => capName(m.toLowerCase()));
  title = title.replace(/^(?:the|my|our)\s+(?=\S)/i, "");
  title = title.charAt(0).toUpperCase() + title.slice(1);
  return { title, day: d.day, start: start == null ? null : hhmm(start), end: end == null ? null : hhmm(end), place, who: who && !/^(the|a|an|my|our|some)$/i.test(who) ? who : null };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** "Dec 18", "december 18th", "12/18": the next one on or after today. */
function monthDay(s: string, today: string): { day: string; rest: string; night: boolean } | null {
  let m = /\b(?:on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s);
  let mo = -1, dd = -1;
  if (m) { mo = MONTHS.indexOf(m[1].slice(0, 3)); dd = +m[2]; }
  else { m = /\b(?:on\s+)?(\d{1,2})\/(\d{1,2})\b/.exec(s); if (m) { mo = +m[1] - 1; dd = +m[2]; } }
  if (!m || mo < 0 || mo > 11 || dd < 1 || dd > 31) return null;
  let y = +today.slice(0, 4);
  const key = (yy: number) => `${yy}-${String(mo + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  if (key(y) < today) y++;
  return { day: key(y), rest: (s.slice(0, m.index) + " " + s.slice(m.index + m[0].length)).replace(/\s+/g, " ").trim(), night: false };
}

/** The same words cut out of the original text (dayRef works on lower case). */
function cutLike(orig: string, lower: string, restLower: string): string {
  const ow = orig.split(" "), lw = lower.split(" "), rw = restLower.split(" ");
  const out: string[] = [];
  let j = 0;
  for (let i = 0; i < lw.length; i++) {
    if (j < rw.length && lw[i] === rw[j]) { out.push(ow[i]); j++; }
  }
  return j === rw.length ? out.join(" ") : restLower;
}

/** A plan he said without a time: "What time?" A bare time answers it ("3:30", "noon", "7pm"). */
export function withTime(p: Plan, said: string): Plan | null {
  const t = saidTime(said.trim().toLowerCase().replace(/[.!]+$/, ""));
  if (!t || t.rest.replace(/\b(at|around|about|is|it'?s|its)\b/g, "").trim()) return null;
  const night = NIGHT.test(p.title);
  const s = timeOf(t.t, night);
  return { ...p, start: hhmm(s), end: hhmm(s + (LONG.test(p.title) ? 120 : 60)) };
}

/** A dump item that is a plan: a day, a time, and an appointment word or a person. */
export function isPlanTitle(title: string): boolean { return APPT.test(title) || WITH.test(title); }
/** Who a plan is with ("Coffee with Marty" → "Marty"). */
export function whoOf(title: string): string | null {
  const w = WITH.exec(title);
  return w && !/^the/i.test(w[1] ?? "") && !/^(a|an|our|some)$/i.test(w[2]) ? capName(w[2].replace(/'s$/, "")) : null;
}
