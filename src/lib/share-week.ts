/* "Text Abby my week" (Dec 26): the week the way he'd write it to her. Work hours, what's on the calendar, Date day.
   His task list stays his. */
import { db } from "./db";
import { addDays, shortTime, today as todayKey } from "./time";
import { blocksFor, dowOf, loadWeek, WEEKDAY } from "./week";
import { kindOf } from "./week";
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { dateStore, nameOf, nextOf } from "./dates";
import { chosenFor, loadDateDay } from "./dateday";
import { factStore } from "./remember";

export async function weekText(from = todayKey(), n = 7): Promise<string> {
  const w = await loadWeek(), all = await db.calendar.toArray(), picked = pickedCalendars(await dayPrefs(), calendarNames(all)), dates = await dateStore.all(), dd = await loadDateDay();
  const out: string[] = ["My week:"];
  for (let i = 0; i < n; i++) {
    const d = addDays(from, i), k = await kindOf(d), bs = blocksFor(w, d), work = bs.find((b) => b.key === "work"), handy = bs.find((b) => b.key === "handyman");
    const t = (x: string) => shortTime(x).replace(/:00$/, "");
    const parts = [k === "off" || (k === "usual" && !work && !handy) ? "off" : (k === "handyman" || (!work && handy)) && handy ? `handyman jobs ${t(handy.start)}–${t(handy.end)}` : work ? `work ${t(work.start)}–${t(work.end)}` : k === "handyman" ? "handyman jobs" : "work"];
    for (const e of all.filter((x) => x.day === d && x.rsvp !== "declined" && !!x.calendar && picked.has(x.calendar) && !(x.start && x.end === x.start)).sort((a, b) => (a.start ?? "").localeCompare(b.start ?? "")).slice(0, 4)) parts.push(`${e.title}${e.all_day || !e.start ? "" : ` at ${t(e.start)}`}`);
    for (const x of dates) if (nextOf(x, from).day === d) parts.push(nameOf(x));
    if (chosenFor(dd, d)?.day === d) parts.push("Date day!");
    out.push(`${WEEKDAY[dowOf(d)].slice(0, 3)}: ${parts.join(", ")}`);
  }
  return out.join("\n");
}
/** Her number, if he's told Perch ("Abby's number is…"). */
export async function numberOf(name: string): Promise<string> {
  const f = (await factStore.all()).find((x) => new RegExp(`\\b${name}\\b`, "i").test(x.text) && /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(x.text));
  return f ? (/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.exec(f.text)?.[0] ?? "").replace(/[^\d+]/g, "") : "";
}
export const smsHref = (to: string, body: string) => `sms:${to}${/iPhone|iPad|Mac/.test(typeof navigator === "undefined" ? "" : navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`;
