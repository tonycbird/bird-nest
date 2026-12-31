/* A thing to do, read for its day and time (Dec 29). Clearhead's quick-add does the reading; this fixes what it can't know:
   "unlock the building at 6" is morning, "leave by 5:30" is a time, and "at 8" said at 9 in the morning is tonight.
   `guess`: he didn't say morning or night and it could be either, so the answer offers the other. Pure. */
import { parseQuick } from "../head/ranges";
import { addDays } from "./time";
import { hear } from "./hear";
import { clockMins, dayIn, isMorningThing, timeIn } from "./when";

/* "by Friday" is a due date to Clearhead only when it says "due". */
export const byDue = (t: string) => t.replace(/\b(?:by|before|no later than)\s+(?=(?:mon|tue|wed|thu|fri|sat|sun|tomorrow|next|this|the\s+\d|(?:the\s+)?end of|\d{1,2}\/|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)/i, "due ");
/* "Tell Abby I'll be home at 6", "let Seth know the doors open at 7", "remind Marty that coffee is Friday". */
const MESSAGE = /^((?:please\s+)?(?:text|tell|email|message|ask|remind|let|call and tell)\s+(?!me\b)(?:my\s+|the\s+)?[\w'.-]+(?:\s+(?!I\b|I'|That\b|The\b|We\b|He\b|She\b|It\b)[A-Z][\w'.-]*)?(?:\s+know)?)\s+(that\s+|if\s+|whether\s+)?((?:(?<=that\s|if\s|whether\s)|(?=(?:i|i'll|i'm|i've|we|we'll|we're|we've|he|he's|she|she's|they|they're|it|it's|the|his|her|my|our|there's)\b)).+)$/i;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const todOf = (t: string) => (t < "12:00" ? "morning" : t < "17:00" ? "afternoon" : "evening");

/* Open in the daytime: "call the insurance company at 9" is 9 tomorrow morning, never 9 at night. */
const BUSINESS = /\b(?:bank|insurance|office|company|county|city hall|doctor|dentist|clinic|vet|pediatrician|pharmacy|store|shop|dmv|school|landlord|mechanic|supplier|when they open|opens?)\b/i;
export type TaskRead = ReturnType<typeof parseQuick> & { heard: { guess: boolean; dayless: boolean } };
export function readTask(raw: string, ctx: unknown, today: string, nowMin: number): TaskRead {
  const said = hear(raw, today), msg = MESSAGE.exec(said);
  // "Text TJ that I'll be there at 6:30": the time is in the message. It isn't when to send it.
  if (msg && msg[3].trim()) { const r = readTask(msg[1], ctx, today, nowMin), tail = `${msg[2] ?? ""}${msg[3]}`.replace(/[.\s]+$/, ""); return { ...r, title: `${(r.title || msg[1]).trim()} ${tail}` }; }
  // A time is a time however it's led: "leave by 5:30", "be there before noon".
  const text = byDue(said).replace(/(?<!\d\s)\bby\s+(\d{1,2}(?::\d{2})?(?:\s?[ap]m)?|noon|midnight)(?=\s|[,.]|$)/i, "at $1");
  const out = parseQuick(text, ctx), f = out.fields as { time?: string | null; when?: string | null; tod?: string | null; repeat?: unknown };
  // "Take out the trash every Tuesday at night": when in the day it is, not part of its name.
  const part = f.time ? null : /[\s,]+(?:at (night)|in the (morning|afternoon|evening))$/i.exec(out.title ?? "");
  if (part && (out.title ?? "").length > part[0].length + 2) { out.title = out.title.slice(0, part.index); f.tod ??= /night|evening/i.test(part[0]) ? "evening" : part[2].toLowerCase(); }
  return { ...out, heard: settleClock(text, out.title, f, today, nowMin) };
}
/** Morning or night, when he didn't say: "unlock the building at 6" is 6 AM, "at 8" said at 9 AM is tonight. Changes `f`. */
export function settleClock(text: string, title: string, f: { time?: string | null; when?: string | null; tod?: string | null; repeat?: unknown }, today: string, nowMin: number, dayKnown = false): { guess: boolean; dayless: boolean } {
  const day = dayIn(text, today), heard = { guess: false, dayless: !day && !dayKnown }, clk = f.time ? timeIn(text, day) : null;
  if (clk && !clk.start.ap && clk.start.h <= 12 && !/\b(?:morning|afternoon|evening|night|tonight)s?\b/i.test(text)) {
    const c = clk.end && !clk.end.ap && clk.start.h > clk.end.h && clk.start.h >= 6 ? { min: (clk.start.h % 12) * 60 + clk.start.m, guess: false } : clockMins(clk.start, `${title} ${text}`); f.time = hhmm(c.min); heard.guess = c.guess && !f.repeat && !(clk.end && clk.start.h >= 7 && clk.end.h >= clk.start.h && clk.end.h <= 12); // "8 to 12" is a morning
    // "Call Dave at 8", said at 9 in the morning: tonight, not an hour ago.
    if (heard.dayless && f.when === today && !f.repeat && c.min <= nowMin && c.min < 720 && c.min + 720 > nowMin && c.min + 720 <= 21 * 60 + 30 && !BUSINESS.test(text) && !isMorningThing(title)) { f.time = hhmm(c.min + 720); heard.guess = true; }
    f.tod = todOf(f.time);
  }
  // "Salt the walks at 5 AM", said at noon: tomorrow's.
  if (heard.dayless && f.time && f.when === today && !f.repeat && mins(f.time) <= nowMin) f.when = addDays(today, 1);
  return heard;
}
