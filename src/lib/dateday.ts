/* Date day (Dec 15, his words): "We are going to add 'date day challenge' into either Monday or Tuesday each week.
   This will be corresponding with a gift we got called 'It's a date!' where we select one from the box and we must do it."
   His picks: choose Monday or Tuesday each Sunday (in Plan your week), no set time, nothing saved: just the reminder.
   On the day: a Date day line on Today and one buzz in the morning. If Sunday slips by, Today asks on Monday. */
import { db } from "./db";
import { setSetting, useSetting } from "./settings";
import { getMark, setMark } from "./marks";
import { addDays } from "./time";
import { dowOf } from "./week";

export interface DateDay { week: string; day: string | null } // week = that week's Monday; day null = not this week
export const DATE_LINE = "Pull a card from It's a date! and go do it.";

/** The Monday this week's choice is for: Sunday and Wednesday–Saturday look ahead; Monday and Tuesday are this week. */
export function dateWeek(today: string): string {
  const dow = dowOf(today);
  if (dow === 1) return today;
  if (dow === 2) return addDays(today, -1);
  return addDays(today, dow === 0 ? 1 : 8 - dow);
}
/** Monday and Tuesday of that week that haven't gone by. */
export function dateChoices(today: string): string[] {
  const mon = dateWeek(today);
  return [mon, addDays(mon, 1)].filter((d) => d >= today);
}
/** His choice for this week, if he made one. */
export function chosenFor(dd: DateDay | null | undefined, today: string): DateDay | null {
  return dd && dd.week === dateWeek(today) ? dd : null;
}
export const useDateDay = () => useSetting<DateDay | null>("dateday", null);
export async function loadDateDay(): Promise<DateDay | null> { return ((await db.settings.get("dateday"))?.value as DateDay | undefined) ?? null; }

/** Pick the day (or null: not this week). Synced, so it's the same on both phones. */
export async function pickDateDay(today: string, day: string | null): Promise<void> {
  await setSetting("dateday", { week: dateWeek(today), day } satisfies DateDay);
}

/** On the day: show the line until he taps it done. */
export function dateDayDone(day: string): boolean { return getMark("dateday") === day; }
export function markDateDayDone(day: string, done = true) { setMark("dateday", done ? day : ""); }

/** What Today shows: "today" on date day, "ask" on Monday/Tuesday with nothing picked, else nothing. */
export function dateDayToday(dd: DateDay | null | undefined, today: string): "today" | "ask" | null {
  const dow = dowOf(today);
  if (dow !== 1 && dow !== 2) return null;
  const c = chosenFor(dd, today);
  if (c) return c.day === today && !dateDayDone(today) ? "today" : null;
  return "ask";
}

/** The morning buzz on date day (9:00), when it's still ahead. */
export function dateDayBuzz(dd: DateDay | null | undefined, today: string, now: number): { id: string; at: number; title: string; body: string; tag: string; url: string; ttl: number }[] {
  if (!dd?.day || dd.day < today) return [];
  const at = new Date(`${dd.day}T09:00:00`).getTime();
  if (at <= now) return [];
  return [{ id: `dateday:${dd.day}`, at, title: "Date day", body: DATE_LINE, tag: "dateday", url: "/?open=today", ttl: 6 * 3600 }];
}

/** "date day Tuesday", "date day is today", "no date day this week" → the day, null (skip), or undefined (not this). */
export function dateDayWords(said: string, today: string): string | null | undefined {
  const s = said.toLowerCase().replace(/[.!?]+$/, "").trim();
  if (!/\bdate ?day\b|\bdate night\b/.test(s)) return undefined;
  if (/\b(no|skip|not this week|skipping|cancel)\b/.test(s)) return null;
  const [mon, tue] = [dateWeek(today), addDays(dateWeek(today), 1)];
  if (/\bmon(day)?\b/.test(s)) return mon;
  if (/\btue(s|sday)?\b/.test(s)) return tue;
  if (/\btoday\b/.test(s)) return dateChoices(today).includes(today) ? today : undefined;
  if (/\btomorrow\b/.test(s)) return dateChoices(today).includes(addDays(today, 1)) ? addDays(today, 1) : undefined;
  return undefined;
}
