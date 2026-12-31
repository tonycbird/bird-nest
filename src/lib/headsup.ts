/* Heads up (Dec 29, his pick #1): "make sure no project, meeting, or bill ever surprises me." Anything with a due date
   comes back 30, 14, 7 and 1 day out, and on the day, until he says Done. It's the task's own due date doing the work:
   no second list to keep. The 30 and 14 day notes stay in the app; 7 days and 1 day also buzz, once, at 8 in the morning.
   Bills keep their own two warnings and birthdays keep theirs; both show in "Coming up" with everything else.
   This file is the rules (pure, for tests), what's coming (one list), and the words. */
import { addDays, today as todayKey } from "./time";
import { dayKey } from "./dayKey";
import { itemStore, type Item } from "./items";
import { WEEKDAY, dowOf } from "./week";
import { dueDay } from "./study";
import { nameOf, nextOf, type KeptDate } from "./dates";
import type { Buzz } from "./push";
import type { Project, Task } from "../head/types";
import type { CalEvent } from "./db";

export const STEPS = [30, 14, 7, 1] as const;
export type Step = 30 | 14 | 7 | 1 | 0 | -1; // 0: it's the day. -1: past due
export const gapDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** What he's already waved off: one saved row per thing ("up:<task id>"), so his phone and his Mac agree. */
export interface UpMark extends Item { seen: string[] } // "2027-06-05:30"
export const upStore = itemStore<UpMark>("up");

/** Which step a thing is in, by days to go. */
export function stepOf(days: number): Step | null {
  if (days < 0) return -1;
  if (days === 0) return 0;
  return ([...STEPS].reverse().find((s) => days <= s) as Step | undefined) ?? null;
}
export type Dated = Pick<Task, "id" | "title" | "due" | "when" | "createdAt"> & { opens?: string | null; status?: string; project?: boolean };
const madeOn = (t: Dated) => (t.createdAt ? dayKey(new Date(t.createdAt)) : "0000-00-00");

/** Does it speak up today, and as which step? Told too late for a step (20 days out): the next one is the first.
    Given a day of its own ("Pick a day"): quiet until the day before. Past due stays until it's done. */
export function liveStep(t: Dated, today: string, seen: string[] = []): { step: Step; days: number; key: string; opens?: boolean } | null {
  if (!t.due || (t.status && t.status !== "open")) return null;
  const days = gapDays(today, t.due), s = stepOf(days);
  // It opens today (or opened this week and he hasn't seen it): once, by itself.
  if (t.opens && t.opens <= today && gapDays(t.opens, today) <= 6 && days > 0 && madeOn(t) <= t.opens && !seen.includes(`${t.due}:open`)) return { step: s ?? 30, days, key: `${t.due}:open`, opens: true };
  if (s === null) return null;
  if (t.opens && t.opens > today) return null; // nothing to do yet
  const key = `${t.due}:${s}`;
  if (s > 0) {
    const day = addDays(t.due, -s);
    if (s > 1 ? madeOn(t) >= day : madeOn(t) > day) return null; // he told Perch that very day: he knows
    if (t.when && s > 1) return null;
    if (seen.includes(key)) return null;
  }
  return { step: s, days, key };
}
/** The warnings still ahead of him, in days: for "I'll say so 14, 7 and 1 day before." */
export function stepsLeft(due: string, today: string): number[] { const d = gapDays(today, due); return STEPS.filter((s) => s < d); }

/* ---------- words ---------- */
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "June 5" as he'd write it; the year only when it isn't obvious. */
export const dayName = (d: string, today: string) => `${MON[+d.slice(5, 7) - 1]} ${+d.slice(8)}${Math.abs(gapDays(today, d)) > 330 ? `, ${d.slice(0, 4)}` : ""}`;
/** "due today", "due tomorrow", "due Friday, Jan 8", "was due Friday". */
export function dueWords(due: string, today: string): string {
  const n = gapDays(today, due), wd = WEEKDAY[dowOf(due)];
  return n === 0 ? "due today" : n === 1 ? "due tomorrow" : n === -1 ? "was due yesterday" : n < 0 ? `was due ${n > -7 ? wd : dayName(due, today)}` : `due ${n < 14 ? `${wd}, ` : ""}${dayName(due, today)}`;
}
export const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : n < 0 ? `${-n} ${n === -1 ? "day" : "days"} late` : `${n} days`);
const list = (x: string[]) => (x.length <= 1 ? x.join("") : `${x.slice(0, -1).join(", ")} and ${x[x.length - 1]}`);
/** "I'll bring it up 30, 14, 7 and 1 day before." */
export function promise(due: string, today: string): string {
  const s = stepsLeft(due, today);
  if (!s.length) return gapDays(today, due) === 1 ? "I'll keep it in front of you." : "";
  return `I'll bring it up ${list(s.map(String))} ${s[s.length - 1] === 1 ? "day" : "days"} before.`;
}

/* ---------- the list ---------- */
export type AheadKind = "task" | "project" | "date" | "bill" | "plan";
export interface Ahead {
  key: string; kind: AheadKind; id: string; title: string; day: string; days: number; sub?: string; start?: string | null;
  due?: string; live?: { step: Step; key: string; opens?: boolean } | null; opens?: string | null; paid?: boolean; picked?: string | null;
}
export interface AheadFacts {
  today: string; tasks: Task[]; projects: Project[]; dates: KeptDate[]; marks: UpMark[];
  bills?: { id: string; name: string; amount: number; date: string; paid: boolean }[]; events?: CalEvent[]; nowMin?: number;
}
const cents = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** Everything with a day on it from `from` to `to`, soonest first. What's past due always leads. */
export function aheadList(f: AheadFacts, from = f.today, to = addDays(f.today, 30)): Ahead[] {
  const out: Ahead[] = [], seen = new Map(f.marks.map((m) => [m.id, m.seen])), inR = (d: string) => d >= from && d <= to;
  for (const t of f.tasks) {
    if (t.status !== "open" || t.grocery || t.someday || !t.due) continue;
    const live = liveStep(t, f.today, seen.get(t.id)), soon = t.opens && t.opens > f.today ? t.opens : null; // not open yet: it sits on the day it opens
    if (!(inR(soon ?? t.due) || (soon && inR(t.due)) || (t.due < f.today && from <= f.today) || (live && from <= f.today))) continue;
    const day = soon && inR(soon) ? soon : t.due;
    out.push({ key: `t:${t.id}`, kind: "task", id: t.id, title: t.title, day, due: t.due, days: gapDays(f.today, day), live, opens: soon, picked: t.when && t.when >= f.today && t.when !== t.due ? t.when : null });
  }
  for (const p of f.projects) {
    if (p.status !== "active" || !p.deadline || !(inR(p.deadline) || (p.deadline < f.today && from <= f.today && gapDays(p.deadline, f.today) <= 30))) continue;
    out.push({ key: `p:${p.id}`, kind: "project", id: p.id, title: p.name, day: p.deadline, days: gapDays(f.today, p.deadline), live: liveStep({ id: p.id, title: p.name, due: p.deadline, when: null, createdAt: p.createdAt, project: true }, f.today, seen.get(p.id)) });
  }
  for (const d of f.dates) { const n = nextOf(d, from > f.today ? from : f.today); if (inR(n.day)) out.push({ key: `d:${d.id}`, kind: "date", id: d.id, title: nameOf(d), day: n.day, days: gapDays(f.today, n.day), sub: n.nth ? (/birthday/i.test(d.what) ? `turning ${n.nth}` : `${n.nth} years`) : undefined }); }
  for (const b of f.bills ?? []) if (!b.paid && inR(b.date)) out.push({ key: `b:${b.id}:${b.date}`, kind: "bill", id: b.id, title: b.name, day: b.date, days: gapDays(f.today, b.date), sub: cents(b.amount) });
  // Meetings: the ones that aren't just his week again (a title that comes round more than once is routine, not news).
  const ev = (f.events ?? []).filter((e) => e.rsvp !== "declined" && !isHold(e)), n = new Map<string, number>();
  for (const e of ev) { const k = e.title.trim().toLowerCase(); n.set(k, (n.get(k) ?? 0) + 1); }
  for (const e of ev) {
    if (!inR(e.day) || (n.get(e.title.trim().toLowerCase()) ?? 0) > 2) continue;
    if (e.day === f.today && f.nowMin != null && e.end && +e.end.slice(0, 2) * 60 + +e.end.slice(3) <= f.nowMin) continue;
    if (e.all_day && out.some((x) => x.kind === "plan" && x.title === e.title)) continue; // a camp is one thing, not five
    out.push({ key: `e:${e.id}`, kind: "plan", id: e.id, title: e.title, day: e.day, days: gapDays(f.today, e.day), start: e.all_day ? null : e.start, sub: e.location?.split(",")[0] });
  }
  const rank = (x: Ahead) => (x.days < 0 ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.day.localeCompare(b.day) || (a.start ?? "").localeCompare(b.start ?? "") || a.title.localeCompare(b.title));
}
/** Perch's own "busy" holds on Google (family, the morning) are not plans. */
export const isHold = (e: Pick<CalEvent, "title">) => /·\s*held$/i.test(e.title.trim());
/** Only what speaks up today: past due first, then the nearest. */
export const speaking = (all: Ahead[]) => all.filter((x) => x.live).sort((a, b) => a.days - b.days);
/** One line: "Elk tag application, due Jun 5, 30 days away". For the ear and the Morning. */
export function upWords(x: Ahead, today: string): string {
  if (x.live?.opens) return `${x.title} is open now, until ${dayName(x.day, today)}`;
  return `${x.title} ${x.days < 0 ? dueWords(x.day, today) : `is ${dueWords(x.day, today)}`}${x.days > 1 ? `, ${x.days} days away` : ""}`;
}

/** 7 days and 1 day, 8 in the morning, once each. Planned as far ahead as the helper keeps them, so they still come if he hasn't opened Perch. */
export const REACH = 44;
export function upBuzzes(tasks: Dated[], today: string, now: number, marks: UpMark[] = [], max = 24): Buzz[] {
  const seen = new Map(marks.map((m) => [m.id, m.seen])), out: Buzz[] = [];
  for (const t of tasks) {
    if (!t.due || (t.status && t.status !== "open") || t.due <= today) continue;
    for (const s of [7, 1] as const) {
      const day = addDays(t.due, -s), at = new Date(`${day}T08:00:00`).getTime();
      if (at <= now + 60_000 || gapDays(today, day) > REACH || madeOn(t) > day || (t.when && s > 1) || (t.opens && t.opens > day) || seen.get(t.id)?.includes(`${t.due}:${s}`)) continue;
      out.push({ id: `up:${t.id}:${t.due}:${s}`.slice(0, 64), at, title: `${t.title.length > 40 ? t.title.slice(0, 38).replace(/\s+\S*$/, "") + "…" : t.title} · ${s === 1 ? "tomorrow" : "7 days"}`, body: s === 1 ? `It's due tomorrow, ${WEEKDAY[dowOf(t.due)]}.` : `It's due ${WEEKDAY[dowOf(t.due)]}, ${dayName(t.due, today)}. Do it now, or pick a day.`, tag: `up${t.id}`.slice(0, 40), url: "/?open=ahead", ttl: 6 * 3600 });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}
export async function gotIt(id: string, key: string): Promise<() => Promise<void>> {
  const m = await upStore.get(id);
  return upStore.save({ id, seen: [...(m?.seen ?? []).slice(-8), key] });
}

/* ---------- what he says ---------- */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidyTitle = (s: string) => cap(s.replace(/^(?:(?:please|hey perch|perch)[, ]+)*(?:(?:remember|note|don'?t (?:let me )?forget|add|save|heads up)(?: that|:|,)?\s+)?/i, "").replace(/^(?:that )?(?:my|the|our|a|an)\s+/i, "").replace(/[\s,;:-]+$/, "").trim());
const DATE_ONLY = /^(?:\s|,|\.|and|on|by|at|the|end|midnight|this|year)*$/i;
/** A bare date ("December 31", "May 1st", "5/1", "Friday"), and nothing else. */
function justDate(s: string, today: string): string | null {
  const m = /^(?:on |by |the )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(s.trim());
  if (m) { const y = m[3] ? (m[3].length === 2 ? 2000 : 0) + +m[3] : 0, k = (yy: number) => `${yy}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`; if (+m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return null; return y ? k(y) : k(+today.slice(0, 4)) >= today ? k(+today.slice(0, 4)) : k(+today.slice(0, 4) + 1); }
  const y = /,?\s*(20\d\d)\s*$/.exec(s), d = dueDay(y ? s.slice(0, y.index) : s, today);
  if (!d || !DATE_ONLY.test(d.rest)) return null;
  return y ? `${y[1]}${d.day.slice(4)}` : d.day;
}
/** "My hunting license expires December 31", "elk applications open May 1 and close June 5",
    "the truck registration is up January 20", "controlled hunts: May 1 to June 5". */
export function dueSaid(said: string, today: string): { title: string; due: string; opens?: string } | null {
  const t = said.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[.!]+$/, "");
  if (!t || /\?$/.test(t) || t.split(" ").length > 18) return null;
  const pair = (a: string, b: string): { opens: string; due: string } | null => {
    const o = justDate(a, today); if (!o) return null;
    const c = justDate(b, today) ?? (/^(?:the )?\d{1,2}(?:st|nd|rd|th)?$/.test(b.trim()) ? `${o.slice(0, 8)}${b.replace(/\D/g, "").padStart(2, "0")}` : null);
    if (!c) return null;
    // "January 15 to February 15", said in late January: it's open now, so the opening day was this year's.
    const open = o > c ? `${+o.slice(0, 4) - 1}${o.slice(4)}` : o;
    return { opens: open, due: c };
  };
  let m = /^(.+?) (?:opens?|starts?|begins?)(?: up)?(?: on)? (.+?)(?:,? and(?: it| they)?|,| then)? (?:closes?|ends?|is over|are over|is due|are due)(?: on| by)? (.+)$/i.exec(t);
  if (m) { const p = pair(m[2], m[3]), title = tidyTitle(m[1]); if (p && title) return { title, ...p }; }
  m = /^(.+?)(?: (?:is|are|runs?|goes|go)(?: open)?(?: from)?| (?:open|window)(?: is)?(?: from)?|:| from| between) (.+?) (?:to|through|thru|until|till|and|-|–) (.+)$/i.exec(t);
  if (m && !/\b(?:work|shift|off|gone|away|vacation|trip|camp|meeting|class|at \d)\b/i.test(t)) { const p = pair(m[2], m[3]), title = tidyTitle(m[1]); if (p && title && title.split(" ").length <= 8 && /\b(?:appl|application|applications|apply|tag|tags|season|window|registration|enroll|enrollment|sign ?ups?|hunts?|draw|license|permit)/i.test(m[1])) return { title, ...p }; }
  m = /^(.+?) (expires?|runs? out|is up|are up|lapses?|closes?|ends?|needs? (?:to be )?renewed|(?:has|have) to be (?:renewed|in|turned in|done|paid)|(?:is|are) due)(?: on| by| at the)? (.+)$/i.exec(t);
  if (m) {
    const d = justDate(m[3], today) ?? (/^end of (?:the|this) year$/i.test(m[3]) ? `${today.slice(0, 4)}-12-31` : null), verb = m[2].toLowerCase(), what = tidyTitle(m[1]);
    if (!d || !what || what.split(" ").length > 8 || /^(?:it|that|this|he|she|they|work|school|church|the day|time|rent)$/i.test(what)) return null;
    if (/^(?:closes?|ends?|is up|are up)$/.test(verb) && !/\b(?:appl|registration|enroll|sign ?ups?|tag|draw|season|window|sale|offer|trial|lease|license|permit|membership|subscription|insurance|warranty|coupon|contract|policy|plate|tabs)/i.test(what)) return null;
    return { title: /^(?:expires?|runs? out|lapses?)$/.test(verb) ? `${what} ${verb}` : /renewed/.test(verb) ? `Renew ${what.charAt(0).toLowerCase() + what.slice(1)}` : what, due: d };
  }
  return null;
}

/* ---------- what he asks ---------- */
export interface AheadAsk { from: string; to: string; due: boolean; label: string }
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const NUM: Record<string, number> = { a: 1, one: 1, two: 2, couple: 2, "couple of": 2, three: 3, few: 3, four: 4, six: 6, thirty: 30, sixty: 60, ninety: 90 };
const monthEnd = (ym: string) => { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; };
/** "in the next 30 days", "this month", "in June", "before June 10": the days he means. */
export function rangeOf(said: string, today: string): { from: string; to: string; label: string } | null {
  const s = said.toLowerCase();
  let m = /\b(?:in |over |for |within )?(?:the )?(?:next|coming|upcoming) (?:(\d{1,3}|a|one|two|three|four|six|thirty|sixty|ninety|(?:a )?(?:couple(?: of)?|few)) )?(days?|weeks?|months?)\b/.exec(s);
  if (m && (m[1] || !/^week$|^month$/.test(m[2]))) {
    const w = (m[1] ?? "one").replace(/^a (?=c|f)/, ""), n = /^\d/.test(w) ? +w : NUM[w] ?? 1, d = n * (m[2].startsWith("day") ? 1 : m[2].startsWith("week") ? 7 : 30);
    return { from: today, to: addDays(today, Math.min(400, Math.max(1, d))), label: `the next ${n === 1 ? m[2] : `${n} ${m[2]}`}` };
  }
  if (/\b(?:this|the rest of (?:the|this)|rest of (?:the|this)|end of (?:the|this)) month\b/.test(s)) return { from: today, to: monthEnd(today.slice(0, 7)), label: "the rest of this month" };
  if (/\bnext month\b/.test(s)) { const [y, mo] = today.split("-").map(Number), ym = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; return { from: `${ym}-01`, to: monthEnd(ym), label: MONTHS[+ym.slice(5) - 1].replace(/^./, (c) => c.toUpperCase()) }; }
  if (/\bnext week\b/.test(s)) { const from = addDays(today, ((8 - dowOf(today)) % 7) || 7); return { from, to: addDays(from, 6), label: "next week" }; }
  if (/\b(?:this|the rest of (?:the|this)|rest of (?:the|this)) week\b/.test(s)) return { from: today, to: addDays(today, 6), label: "this week" };
  if (/\b(?:this|the rest of (?:the|this)|rest of (?:the|this)|end of (?:the|this)) year\b/.test(s)) return { from: today, to: `${today.slice(0, 4)}-12-31`, label: "the rest of this year" };
  m = new RegExp(`\\b(before|by|until|till|through|on)? ?(?:the )?(?:end of )?${MON_RE}\\.?(?: (\\d{1,2})(?:st|nd|rd|th)?)?\\b`).exec(s);
  if (m) {
    const mo = MONTHS.findIndex((x) => x.startsWith(m![2].slice(0, 3))) + 1;
    if (m[2] === "may" && !m[3] && !/\b(?:in|before|by|until|till|through|for|does|is) (?:the end of )?may\b/.test(s)) return null; // "may I…"
    const pad = String(mo).padStart(2, "0"), y0 = +today.slice(0, 4), name = MONTHS[mo - 1].replace(/^./, (c) => c.toUpperCase());
    if (m[3]) {
      const k = (y: number) => `${y}-${pad}-${m![3].padStart(2, "0")}`, d = k(y0) >= today ? k(y0) : k(y0 + 1);
      return m[1] === "on" || !m[1] ? { from: d, to: d, label: `${name} ${+m[3]}` } : { from: today, to: m[1] === "before" ? addDays(d, -1) : d, label: `${m[1] === "before" ? "before" : "through"} ${name} ${+m[3]}` };
    }
    const ym = `${`${y0}-${pad}` >= today.slice(0, 7) ? y0 : y0 + 1}-${pad}`;
    return m[1] && m[1] !== "on" ? { from: today, to: m[1] === "before" ? addDays(`${ym}-01`, -1) : monthEnd(ym), label: `${m[1] === "before" ? "before" : "through"} ${name}` } : { from: ym === today.slice(0, 7) ? today : `${ym}-01`, to: monthEnd(ym), label: name };
  }
  return null;
}
/** "What's coming up in the next 30 days?", "what's due before June 10?", "what do I have in June?", "any deadlines?" */
export function aheadAsk(said: string, today: string): AheadAsk | null {
  const s = said.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().replace(/[?.!]+$/, "");
  if (/\b(?:add|move|cancel|remind|schedule|book|change|spend|spent|cost|afford|weather|free|open time|study)\b/.test(s) || s.split(" ").length > 14) return null;
  const r = rangeOf(s, today), due = /\b(?:due|deadlines?|expires?|expiring|renew(?:als?)?)\b/.test(s);
  if (/^(?:(?:show|tell|give|open)(?: me)? )?(?:my |the |any |all )?(?:upcoming |coming )?(?:deadlines?|due dates?|heads ?ups?)$/.test(s) || /^(?:what|any|are there any|do i have any)\b.*\bdeadlines?\b/.test(s)) return { ...(r ?? { from: today, to: addDays(today, 60), label: "the next 60 days" }), due: true };
  if (due && /^(?:what|what's|whats|anything|is anything|is there anything|do i have anything|are any|which)\b/.test(s) && !/\b(?:bills?|when)\b/.test(s) && (r || /^(?:what(?:'s| is| all is|s)?|anything|is anything|is there anything|do i have anything) (?:(?:coming )?due|expiring|coming due)(?: (?:soon|next|coming up|for me))?$/.test(s))) return { ...(r ?? { from: today, to: addDays(today, 30), label: "the next 30 days" }), due: true };
  if (/^(?:what'?s|what is|anything|is anything|show me what'?s|tell me what'?s|do i have anything|what do i have|what have i got)(?: all)? (?:coming up|ahead|on the horizon|up ahead)\b/.test(s) || /^(?:coming up|look ahead|what'?s ahead|the next (?:30|thirty) days)$/.test(s)) return { ...(r ?? { from: today, to: addDays(today, 30), label: "the next 30 days" }), due: false };
  if (!r || r.label === "this week" || r.label === "next week") return null;
  if (/^(?:what'?s|what is|what do (?:i|we) have|what have (?:i|we) got|do (?:i|we) have anything|anything|is there anything|how'?s|how is|how does|what does|am i busy|are we busy|what are (?:we|you|i))\b/.test(s) && /\b(?:have|got|going on|happening|look|looking|like|busy|on my calendar|on the calendar|scheduled|planned|in|on|doing|month|days|weeks)\b/.test(s)) return { ...r, due: false };
  return null;
}
/** The answer, one line a day, seven at most. `cal`: the last day the calendar copy reaches. */
export function aheadAnswer(a: AheadAsk, all: Ahead[], today: string, cal: string | null): { text: string; more: number } {
  const xs = all.filter((x) => (a.due ? x.kind !== "plan" && x.kind !== "date" : true)), head = a.label.charAt(0).toUpperCase() + a.label.slice(1);
  const far = !a.due && cal && a.to > cal ? ` I can see your calendar through ${dayName(cal, today)}.` : "";
  if (!xs.length) return { text: `${a.due ? "Nothing due" : "Nothing"} ${/^(?:before|through)/.test(a.label) ? a.label : /^(?:today|tomorrow)$/.test(a.label) ? a.label : /\d$|day$/.test(a.label) ? `on ${a.label}` : `in ${a.label}`} that I know of.${far}`, more: 0 };
  const word = (x: Ahead) => `${x.title}${x.kind === "bill" ? `, ${x.sub}` : x.kind === "task" || x.kind === "project" ? (x.days < 0 ? "" : x.opens && x.day === x.opens ? " opens" : " (due)") : x.start ? ` at ${clock(x.start)}` : ""}`;
  const byDay = new Map<string, string[]>();
  for (const x of xs) { const k = x.days < 0 ? "Past due" : x.days === 0 ? "Today" : x.days === 1 ? "Tomorrow" : `${WEEKDAY[dowOf(x.day)].slice(0, 3)}, ${dayName(x.day, today)}`; byDay.set(k, [...(byDay.get(k) ?? []), word(x)]); }
  const lines = [...byDay].map(([k, v]) => `${k}: ${v.join("; ")}.`), shown = lines.slice(0, 7), more = lines.length - shown.length;
  return { text: `${head}:\n${shown.join("\n")}${more > 0 ? `\nAnd ${more} more ${more === 1 ? "day" : "days"}.` : ""}${far ? `\n${far.trim()}` : ""}`, more };
}
const clock = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`; };
