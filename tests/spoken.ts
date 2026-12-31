/* How he actually talks (Dec 29, his TJ sentence: "Hey tomorrow I have a meeting at 6:30 in the morning with TJ at Union
   coffee" went on the calendar for 6:30 PM, titled "Hey I have a meeting in the morning with TJ").
   Sentences built from the pieces people really say, in every order, each with its right answer. Seeded: the same every run. */
import { addDays } from "../src/lib/time";

export const TODAY = "2026-12-29"; // a Tuesday
export interface Want { title: string; day: string; start: string; place?: string; who?: string | null; end?: string }
export interface Spoken { said: string; want: Want }

/* ---------- pieces ---------- */
export const OPEN = ["", "", "", "hey ", "Hey ", "hey perch ", "okay so ", "so ", "um ", "alright ", "oh ", "oh yeah ", "hey so ", "okay ", "um so ", "real quick ", "just so you know ", "oh and ", "I forgot ", "I just remembered ", "before I forget "];
/** The day, said a few ways. */
export const DAYS: [string, string][] = [
  ["tomorrow", addDays(TODAY, 1)], ["Friday", "2027-01-01"], ["on Friday", "2027-01-01"], ["this Friday", "2027-01-01"], ["this coming Friday", "2027-01-01"], ["Saturday", "2027-01-02"], ["on Monday", "2027-01-04"],
  ["this upcoming Monday", "2027-01-04"], ["January 5th", "2027-01-05"], ["on January 5th", "2027-01-05"], ["on January fifth", "2027-01-05"], ["on the 5th", "2027-01-05"], ["on the fifth", "2027-01-05"], ["Tuesday January 5th", "2027-01-05"],
  ["the day after tomorrow", addDays(TODAY, 2)], ["a week from Friday", "2027-01-08"], ["next Friday", "2027-01-08"], ["on the 5th of January", "2027-01-05"], ["on Thursday", "2026-12-31"], ["in two weeks", "2027-01-12"], ["in 3 days", "2027-01-01"],
];
/** Day and part of day said together. */
export const DAYPART: [string, string, "am" | "pm"][] = [
  ["tomorrow morning", addDays(TODAY, 1), "am"], ["Friday morning", "2027-01-01", "am"], ["on Saturday morning", "2027-01-02", "am"], ["tomorrow afternoon", addDays(TODAY, 1), "pm"], ["tomorrow night", addDays(TODAY, 1), "pm"],
  ["Friday night", "2027-01-01", "pm"], ["tomorrow evening", addDays(TODAY, 1), "pm"], ["Thursday evening", "2026-12-31", "pm"], ["Saturday afternoon", "2027-01-02", "pm"], ["tonight", TODAY, "pm"], ["this evening", TODAY, "pm"],
];
type T = [string, string]; // said → 24h
const hm = (h: number, m = 0) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
/** The time with its half of the day said out loud. */
export const SURE_TIMES: T[] = [
  ["at 6:30 in the morning", "06:30"], ["at six thirty in the morning", "06:30"], ["at 6:30 a.m.", "06:30"], ["at 6:30 AM", "06:30"], ["at 6:30am", "06:30"], ["at half past six in the morning", "06:30"], ["at 630 in the morning", "06:30"], ["at 6 30 in the morning", "06:30"],
  ["6:30 in the morning", "06:30"], ["at 5 in the morning", "05:00"], ["at five in the morning", "05:00"], ["at 7 o'clock in the morning", "07:00"], ["at seven o'clock in the morning", "07:00"], ["at quarter to seven in the morning", "06:45"], ["at a quarter after 6 in the morning", "06:15"],
  ["at 2 in the afternoon", "14:00"], ["at two in the afternoon", "14:00"], ["at 2:15 in the afternoon", "14:15"], ["at 3 p.m.", "15:00"], ["at three pm", "15:00"], ["at 6:30 in the evening", "18:30"], ["at 7 at night", "19:00"], ["at seven at night", "19:00"], ["at 8:30 at night", "20:30"], ["at 7 PM", "19:00"],
  ["at noon", "12:00"], ["at 12 noon", "12:00"], ["at around 6:30 in the morning", "06:30"], ["at like 6:30 in the morning", "06:30"], ["around 6:30 in the morning", "06:30"], ["at about 7 in the morning", "07:00"], ["at 10:45 in the morning", "10:45"], ["at eleven in the morning", "11:00"], ["at 9 in the morning", "09:00"],
  ["at 5:15 a.m. in the morning", "05:15"], ["bright and early at 5:30", "05:30"], ["at ten thirty in the morning", "10:30"], ["at eight forty five in the morning", "08:45"], ["at one in the afternoon", "13:00"], ["at 1:30 in the afternoon", "13:30"], ["at twelve thirty in the afternoon", "12:30"], ["at 6 in the morning", "06:00"],
];
/** A bare hour: its half of the day comes from a day part next to it. */
export const BARE: [string, number, number][] = [["at 6:30", 6, 30], ["at six thirty", 6, 30], ["at 7", 7, 0], ["at 7 o'clock", 7, 0], ["at seven", 7, 0], ["at quarter to 8", 7, 45], ["at 8:15", 8, 15], ["at 630", 6, 30], ["at 5", 5, 0], ["at 9", 9, 0], ["at 10", 10, 0]];

export const WHO: [string, string, string | null][] = [ // said, in the title, who to confirm with
  ["TJ", "TJ", "TJ"], ["Marty", "Marty", "Marty"], ["Chris", "Chris", "Chris"], ["Pastor Mike", "Pastor Mike", "Pastor Mike"], ["the Harpers", "the Harpers", null], ["my dad", "my dad", "Dad"], ["the elders", "the elders", null], ["John Smith", "John Smith", "John Smith"], ["TJ and Chris", "TJ and Chris", "TJ"], ["Aaron", "Aaron", "Aaron"],
];
export const PLACE: [string, string][] = [["at Union coffee", "Union Coffee"], ["at Union Coffee", "Union Coffee"], ["over at Union Coffee", "Union Coffee"], ["at the church", "the church"], ["at Java", "Java"], ["at my house", "my house"], ["at the CdA campus", "the CdA campus"], ["at Thomas's house", "Thomas's house"], ["at Panera Bread", "Panera Bread"], ["at the Post Falls campus", "the Post Falls campus"]];
/** Event words: how he brings it up, and the title it should get. */
export const EVENT: [string, string][] = [
  ["I have a meeting", "Meeting"], ["I've got a meeting", "Meeting"], ["I got a meeting", "Meeting"], ["we have a meeting", "Meeting"], ["there's a meeting", "Meeting"], ["meeting", "Meeting"], ["I have coffee", "Coffee"], ["I'm having coffee", "Coffee"], ["I'm getting coffee", "Coffee"], ["I'm grabbing lunch", "Lunch"],
  ["we're having dinner", "Dinner"], ["I have lunch", "Lunch"], ["coffee", "Coffee"], ["lunch", "Lunch"], ["put a meeting on my calendar", "Meeting"], ["schedule a meeting", "Meeting"], ["add a meeting", "Meeting"], ["can you put a meeting on my calendar", "Meeting"], ["set up a meeting", "Meeting"], ["I have an interview", "Interview"], ["I'm supposed to have a meeting", "Meeting"], ["I have a call", "Call"], ["I'm meeting", "Meeting"],
];
export const SOLO: [string, string][] = [ // no "with" needed
  ["I have a dentist appointment", "Dentist appointment"], ["dentist appointment", "Dentist appointment"], ["I have a haircut", "Haircut"], ["I've got a doctor's appointment", "Doctor appointment"], ["the baby has a doctor's appointment", "Baby's doctor appointment"], ["Abby has a dentist appointment", "Abby's dentist appointment"], ["I have a staff meeting", "Staff meeting"], ["there's a staff meeting", "Staff meeting"],
  ["we have small group", "Small group"], ["I have youth group", "Youth group"], ["Bible study", "Bible study"], ["we have a wedding", "Wedding"], ["I have a job interview", "Job interview"], ["my dentist appointment is", "Dentist appointment"], ["the staff meeting is", "Staff meeting"], ["I've got an eye appointment", "Eye appointment"], ["we've got a birthday party", "Birthday party"], ["there's a funeral", "Funeral"], ["I have rehearsal", "Rehearsal"], ["I have a safety team meeting", "Safety team meeting"],
];

/* ---------- a small, steady dice ---------- */
export function dice(seed: number) { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return { r, of: <X,>(xs: readonly X[]): X => xs[Math.floor(r() * xs.length)] }; }
const join = (...xs: string[]) => xs.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** `n` plans said out loud, every order people use. */
export function spokenPlans(n: number, seed = 11): Spoken[] {
  const d = dice(seed), out: Spoken[] = [];
  while (out.length < n) {
    const solo = d.r() < 0.35, ev = solo ? d.of(SOLO) : d.of(EVENT), who = solo ? null : d.of(WHO), place = d.r() < 0.55 ? d.of(PLACE) : null;
    let day: string, start: string, whenSaid: string, daySaid = "", timeSaid = "";
    const kind = d.r();
    if (kind < 0.5) { const a = d.of(DAYS), t = d.of(SURE_TIMES); day = a[1]; start = t[1]; daySaid = a[0]; timeSaid = t[0]; }
    else { const p = d.of(DAYPART), b = d.of(BARE); day = p[1]; const h = p[2] === "am" ? b[1] : b[1] % 12 + 12; start = hm(h, b[2]); daySaid = p[0]; timeSaid = b[0]; }
    whenSaid = d.r() < 0.5 ? join(daySaid, timeSaid) : join(timeSaid, daySaid);
    const w = who ? `with ${who[0]}` : "", p = place ? place[0] : "", E = ev[0], is = / is$/.test(E), meets = /^I'm meeting$/.test(E);
    const W = meets ? who![0] : w; // "I'm meeting TJ"
    const order = is ? 0 : Math.floor(d.r() * 8);
    let s: string;
    if (order === 0) s = join(E, W, whenSaid, p);
    else if (order === 1) s = join(daySaid, E, W ? (meets ? W : "") : "", timeSaid, meets ? "" : W, p); // his sentence
    else if (order === 2) s = join(whenSaid, E, W, p);
    else if (order === 3) s = join(E, W, p, whenSaid);
    else if (order === 4) s = join(E, meets ? W : "", p, meets ? "" : W, whenSaid);
    else if (order === 5) s = join(E, meets ? W : "", timeSaid, daySaid, meets ? "" : W, p);
    else if (order === 6) s = join(daySaid, timeSaid, E, W, p);
    else s = join(E, W, daySaid, p, timeSaid);
    if (/on my calendar/.test(E) && !meets) s = s.replace(/^(.*?)(put a meeting) on my calendar(.*)$/, (_m, a: string, b: string, c: string) => (d.r() < 0.5 ? `${a}${b}${c} on my calendar` : `${a}${b} on my calendar${c}`));
    if (/^(?:in two weeks|in 3 days)$/.test(daySaid) && order === 7) continue;
    let said = d.of(OPEN) + s; if (d.r() < 0.3) said = cap(said); if (d.r() < 0.15) said += "."; if (d.r() < 0.06) said += " please"; if (d.r() < 0.04) said += " thanks";
    const title = join(ev[1], who ? `with ${who[1]}` : "");
    out.push({ said, want: { title, day, start, ...(place ? { place: place[1] } : {}), who: who ? who[2] : null } });
  }
  return out;
}
