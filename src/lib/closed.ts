/* "Office Closed" is on his calendar, but his usual week still says Work (Dec 29: it was there, that very week).
   Perch asks, one tap; it never changes his day by itself. "Office Closes Early 2PM" asks too: done at 2? */
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { db } from "./db";
import { endOf } from "./coach";
import { getMark, markNow, setMark } from "./marks";
import { loadDay } from "./river";
import { addDays, minutes, nowHHMM, today as todayKey } from "./time";
import { WEEKDAY, blocksFor, dowOf, kindOf, loadWeek, swapDay, weekKeyOf } from "./week";

export interface Closing { id: string; title: string; days: string[]; until: string | null }
const PLACE = "(?:office|church|campus|building|work)s?";
const SHUT = new RegExp(`\\b${PLACE}\\b.{0,24}\\bclosed\\b|^closed\\b|\\bno work\\b`, "i");
const EARLY = /\bclos(?:e|es|ed|ing)\s+(?:early|at)\b|\bearly (?:close|closing|closure|release)\b/i;

/** The time in "Office Closes Early 2PM", "closing at 2:30", "closes at noon". */
export function closesAt(title: string): string | null {
  if (!EARLY.test(title)) return null;
  if (/\bnoon\b/i.test(title)) return "12:00";
  const m = title.match(/\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i) ?? title.match(/\bat\s+(\d{1,2})(?::([0-5]\d))?\b/i);
  if (!m || +m[1] < 1 || +m[1] > 12) return null;
  const h = (+m[1] % 12) + (m[3] ? (/pm/i.test(m[3]) ? 12 : 0) : +m[1] < 8 || +m[1] === 12 ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
}
/** Is this all-day event one that shuts the office? "2PM" for an early one, "" for the whole day, null for neither. */
export const shuts = (title: string): string | null => closesAt(title) ?? (SHUT.test(title) && !EARLY.test(title) ? "" : null);

const ids = (s: string) => s.split(",").filter(Boolean);
/** "I'm still working": don't ask about this one again. */
export function stillWorking(id: string): () => void {
  const was = getMark("closed");
  setMark("closed", [...ids(was).filter((x) => x !== id), id].slice(-12).join(","));
  return () => setMark("closed", was);
}
const googleId = (id: string) => id.split("|")[0];

/** What's on his calendar all day ("Carpet Cleaning PF"). Something weeks long ("21 Day Fast") is said on its first day only. */
export async function allDayOn(day: string): Promise<string[]> {
  const all = await db.calendar.toArray(), picked = pickedCalendars(await dayPrefs(), calendarNames(all));
  return all.filter((e) => e.day === day && (e.all_day || !e.start) && e.rsvp !== "declined" && (!e.calendar || picked.has(e.calendar)))
    .filter((e) => { const run = all.filter((x) => googleId(x.id) === googleId(e.id)); return run.length <= 5 || !run.some((x) => x.day < day); }).map((e) => e.title);
}

/** The first of these days that his calendar says is closed while his week still has work on it, and the days after it that the same event covers. */
export async function closingOn(days: string[], again = false): Promise<Closing | null> {
  const all = await db.calendar.toArray(), picked = pickedCalendars(await dayPrefs(), calendarNames(all)), w = await loadWeek(), no = again ? [] : ids(await markNow("closed"));
  const works = async (day: string, until: string | null) => {
    if ((await kindOf(day)) !== "usual") return false;
    const laid = (await loadDay(day)).filter((b) => !b.deleted_at && weekKeyOf(b) === "work"), usual = blocksFor(w, day).find((b) => b.key === "work");
    if (!usual || (laid.length && laid.every((b) => b.status === "skipped"))) return false;
    const end = laid.find((b) => b.status === "open") ? endOf(laid.find((b) => b.status === "open")!) : minutes(usual.end);
    return (day !== todayKey() || end > minutes(nowHHMM())) && (!until || end > minutes(until));
  };
  for (const day of days) for (const e of all) {
    if (e.day !== day || !e.all_day || e.rsvp === "declined" || (e.calendar && !picked.has(e.calendar))) continue;
    const id = googleId(e.id), s = shuts(e.title); if (s === null || no.includes(id) || !(await works(day, s || null))) continue;
    const on = [day]; for (let d = addDays(day, 1); all.some((x) => x.day === d && googleId(x.id) === id); d = addDays(d, 1)) if (await works(d, s || null)) on.push(d);
    return { id, title: e.title, days: on, until: s || null };
  }
  return null;
}

const day1 = (d: string, today: string) => (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : WEEKDAY[dowOf(d)]);
/** "tomorrow through Friday", "today and Monday" */
export function closedWhen(days: string[], today: string): string {
  const w = days.map((d) => day1(d, today)), row = days.every((d, i) => !i || d === addDays(days[i - 1], 1));
  return w.length === 1 ? w[0] : row && w.length > 2 ? `${w[0]} through ${w[w.length - 1]}` : `${w.slice(0, -1).join(", ")} and ${w[w.length - 1]}`;
}
const oclock = (hm: string) => { const [h, m] = hm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}`; };
/** The one question, in his words: "Tomorrow through Friday. Take Work off?" */
export function closedAsk(c: Closing, today: string): { when: string; ask: string; yes: string; no: string } {
  const when = closedWhen(c.days, today);
  return { when: when.charAt(0).toUpperCase() + when.slice(1), ask: c.until ? `Done at ${oclock(c.until)}?` : "Take Work off?", yes: c.until ? `Done at ${oclock(c.until)}` : c.days.length > 1 ? "Days off" : "Day off", no: "I'm working" };
}
/** Yes: those days are days off (or Work ends early). His plans stay, and one Undo puts it all back. */
export async function takeClosed(c: Closing, today: string): Promise<{ text: string; undo: () => Promise<void> }> {
  const us: (() => unknown)[] = [], when = closedWhen(c.days, today), When = when.charAt(0).toUpperCase() + when.slice(1), many = c.days.length > 1;
  if (c.until) { const { shift } = await import("./everyday-acts"), [h, m] = c.until.split(":").map(Number); for (const d of c.days) { const r = await shift(d, null, { h: ((h + 11) % 12) + 1, m, ap: h < 12 ? "am" : "pm" }, today); if (r.undo) us.push(r.undo); } }
  else for (const d of c.days) us.push(await swapDay(d, "off"));
  return { text: c.until ? `${When}: work ends at ${oclock(c.until)}.` : `${When} ${many ? "are days" : "is a day"} off now. Your plans stay.`, undo: async () => { for (const u of us.reverse()) await u(); } };
}
