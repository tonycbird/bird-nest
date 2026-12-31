/* "Read me my day" (Dec 26): his day as a few plain sentences, for the ear first. The same facts as the Morning, in the
   order a good assistant would say them: what kind of day, the weather if it matters, who he's seeing, what's due, what
   matters most. Works for tomorrow too (closing the day). The words are pure, for tests. */
import { db } from "./db";
import { addDays, minutes, nowHHMM, shortTime, today as todayKey } from "./time";
import { hello, headsUp, oneFor, weather, wxLook, type HeadsUp, type Wx } from "./morning";
import { blocksFor, dowOf, isExtraKey, loadWeek, WEEKDAY, weekKeyOf } from "./week";
import { kindOf } from "./week";
import { loadDay } from "./river";
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { comingUp, dateStore, nameOf, whenIn } from "./dates";
import { dateDayToday, loadDateDay } from "./dateday";
import { studyView, turnFor } from "./study";
import { dueLists } from "./lists";
import { dueBills, moneyNow } from "./budget";
import { moneySaid } from "./money-day";
import { fmtMoney } from "./money";
import { focusNow } from "./focus";
import { speakingNow } from "./ahead";
import { upWords } from "./headsup";
import { clock } from "./talk-words";

export interface BriefFacts {
  hour: number; day: string; tomorrow: boolean;                                // tomorrow: he's asking tonight about the day after
  shape: { kind: "work" | "handyman" | "off" | "none"; start?: string; end?: string; next?: boolean }; // next: work hasn't started yet
  wx: { word: string; hi: number; lo: number } | null; ups: string[];
  meetings: { title: string; start: string | null; place: string | null }[]; tasks: string[]; one: string | null; oneDone: boolean;
  special: string[]; dateDay: boolean; study: string | null; lists: string[]; bills?: string[]; money?: string | null; soon?: string[];
  /** The extras he said yes to (Dec 30). */ picked?: string[];
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const list = (x: string[]) => (x.length <= 1 ? x.join("") : x.length === 2 ? x.join(" and ") : `${x.slice(0, -1).join(", ")}, and ${x[x.length - 1]}`);
const few = (n: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n] ?? String(n);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const trim = (t: string) => t.replace(/[.!?\s]+$/, "");

export function briefWords(f: BriefFacts): string[] {
  const out: string[] = [], date = `${WEEKDAY[dowOf(f.day)]}, ${MONTHS[+f.day.slice(5, 7) - 1]} ${+f.day.slice(8)}`;
  out.push(f.tomorrow ? `Tomorrow is ${date}.` : `${hello(f.hour)}, Anthony. It's ${date}.`);
  for (const s of f.special) out.push(`${s}.`);
  const s = f.shape;
  if (s.kind === "off") out.push(f.tomorrow ? "It's a day off." : "It's your day off. No rush.");
  else if (s.kind === "work") out.push(s.next === false ? `You're at work until ${shortTime(s.end!)}.` : `Work is ${shortTime(s.start!)} to ${shortTime(s.end!)}.`);
  else if (s.kind === "handyman") out.push(s.next === false ? `It's a handyman day, until ${shortTime(s.end!)}.` : `It's a handyman day, ${shortTime(s.start!)} to ${shortTime(s.end!)}.`);
  if (f.wx) out.push(`${f.wx.word}, high of ${f.wx.hi}°, low of ${f.wx.lo}°.${f.ups.length ? " " + f.ups.join(" ") : ""}`);
  if (f.dateDay) out.push("It's Date day. Pull a card and go.");
  if (f.meetings.length) {
    const say = (m: BriefFacts["meetings"][number]) => `${trim(m.title)}${m.start ? ` at ${clock(m.start)}` : ", all day"}${m.place ? `, ${trim(m.place)}` : ""}`;
    out.push(f.meetings.length === 1 ? `One thing on your calendar: ${say(f.meetings[0])}.` : `${cap(few(f.meetings.length))} things on your calendar.`);
    if (f.meetings.length > 1) for (const m of f.meetings.slice(0, 5)) out.push(`${cap(say(m))}.`);
    if (f.meetings.length > 5) out.push(`And ${f.meetings.length - 5} more.`);
  } else out.push("Nothing on your calendar.");
  if (f.money) out.push(f.money);
  if (f.bills?.length) out.push(`${cap(list(f.bills))} ${f.bills.length === 1 ? "is" : "are"} due ${f.tomorrow ? "tomorrow" : "today"}.`);
  if (f.soon?.length) { for (const u of f.soon.slice(0, 3)) out.push(`${trim(u)}.`); if (f.soon.length > 3) out.push(`And ${few(f.soon.length - 3)} more coming up.`); }
  if (f.lists.length) out.push(`${list(f.lists)} ${f.lists.length === 1 ? "is" : "are"} waiting when you start.`);
  if (f.tasks.length) out.push(f.tasks.length === 1 ? `One thing to do: ${trim(f.tasks[0])}.` : f.tasks.length <= 3 ? `${cap(few(f.tasks.length))} things to do: ${list(f.tasks.map(trim))}.` : `${cap(few(f.tasks.length))} things to do. First up: ${list(f.tasks.slice(0, 3).map(trim))}.`);
  else if (!f.tomorrow) out.push("Your list is clear.");
  if (f.picked?.length) out.push(`You picked ${list(f.picked)}.`);
  if (f.study) out.push(`Tonight's study is ${trim(f.study)}.`);
  if (f.one && !f.oneDone) out.push(`And the one that matters most: ${trim(f.one)}.`);
  out.push(f.tomorrow ? "That's tomorrow. Rest well." : f.oneDone ? "Your one thing is already done. Well done." : f.hour < 12 ? "That's your day. Go get it." : "That's the rest of it. You've got this.");
  return out;
}

export async function briefFacts(day: string, now = { today: todayKey(), min: minutes(nowHHMM()) }): Promise<BriefFacts> {
  const tomorrow = day > now.today, min = tomorrow ? 0 : now.min;
  const [blocks, w, kind, events, tasks, one, dates, dd, study, lists] = await Promise.all([
    loadDay(day), loadWeek(), kindOf(day), db.calendar.where("day").equals(day).toArray(), db.tasks.where("status").equals("open").toArray(), oneFor(day), dateStore.all(), loadDateDay(), studyView(now.today, now.min).catch(() => null), tomorrow ? Promise.resolve([]) : dueLists(day, 23 * 60).catch(() => [])]);
  const at = (k: string) => blocks.find((b) => b.status !== "skipped" && weekKeyOf(b) === k) ?? (blocks.length ? undefined : blocksFor(w, day).find((b) => b.key === k));
  const work = at("work"), handy = at("handyman"), main = kind === "off" ? undefined : work ?? handy;
  const picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
  const meetings = events.filter((e) => e.rsvp !== "declined" && !!e.calendar && picked.has(e.calendar) && (e.all_day || (!!e.start && minutes(e.end ?? e.start) > min)))
    .sort((a, b) => (a.all_day ? "" : a.start ?? "").localeCompare(b.all_day ? "" : b.start ?? "")).map((e) => ({ title: e.title, start: e.all_day ? null : e.start, place: e.location ? e.location.split(",")[0] : null }));
  const wx: Wx | null = await weather(now.today).catch(() => null);
  const t = tomorrow ? wx?.tomorrow : wx, evening = blocks.find((b) => weekKeyOf(b) === "study" && b.status === "open"), turn = evening && study ? turnFor(study, day, evening.id) : null;
  const ups: HeadsUp[] = wx && !tomorrow ? headsUp(wx, Math.floor(min / 60)) : [];
  return {
    hour: Math.floor(now.min / 60), day, tomorrow,
    shape: main && main.end && minutes(main.end) > min ? { kind: work ? "work" : "handyman", start: main.start, end: main.end, next: minutes(main.start) > min } : { kind: kind === "off" || at("dayoff") ? "off" : "none" },
    wx: t ? { word: wxLook(t.code).word, hi: Math.round(t.hi), lo: Math.round(t.lo) } : null, ups: ups.map((u) => u.text), meetings,
    tasks: tasks.filter((x) => !x.grocery && !x.someday && !x.waiting && !!x.when && (tomorrow ? x.when === day : x.when <= day) && x.id !== one?.taskId).sort((a, b) => Number(b.important) - Number(a.important) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.createdAt - b.createdAt).map((x) => x.title),
    one: one?.text ?? null, oneDone: !!one && (one.done || (!!one.taskId && (await db.tasks.get(one.taskId))?.status === "done")),
    special: comingUp(dates.map((d) => ({ ...d, seen: [] })), day).filter((x) => x.days <= 2 || x.days === 7).map((x) => `${nameOf(x.d)} is ${tomorrow && x.days === 0 ? "tomorrow" : whenIn(x)}`),
    dateDay: dateDayToday(dd, day) === "today", study: turn ? turn.p.title : null, picked: blocks.filter((b) => b.status === "open" && isExtraKey(weekKeyOf(b)) && !(turn && b.id === evening?.id)).map((b) => (/^(?:Study|Gym|Devotional|Wind down)$/.test(b.title) ? `${b.title === "Devotional" ? "your devotional" : b.title === "Gym" ? "the gym" : b.title.toLowerCase()}` : trim(b.title))), lists: lists.map((l) => l.name),
    bills: focusNow().bills ? (await dueBills(now.today, tomorrow ? 1 : 0, 0).catch(() => [])).filter((b) => !b.paid && b.date === day).map((b) => `${b.name}, ${fmtMoney(b.amount, true)},`) : [],
    soon: tomorrow ? [] : await speakingNow(day).then((xs) => xs.map((x) => upWords(x, day))).catch(() => []),
    money: focusNow().money && !tomorrow ? await moneyNow(day).then((m) => (m ? moneySaid(m, day) : null)).catch(() => null) : null,
  };
}
export const briefFor = async (day = todayKey()) => briefWords(await briefFacts(day));
export const nextDay = () => addDays(todayKey(), 1);
