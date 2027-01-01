/* The number on Perch's icon (Dec 13, ROADMAP N7): only what needs him today. Invites to answer, people to
   confirm, people he's waiting on, bills and anything else due or late, asks from Slack and mail, what Abby asked on her sheet, and a dump waiting to be put away. Nothing else, so a
   number always means "something is waiting for you", and no number means you're clear.
   iPhone home-screen web apps can show it (iOS 16.4+) once notifications are allowed (Buzz). */
import { liveQuery } from "dexie";
import { db, type CalEvent } from "./db";
import { addDays, minutes, nowHHMM, today as todayKey } from "./time";
import { calendarNames, dayPrefs, pickedCalendars } from "./autofill";
import { toAnswer } from "./answers";
import { toConfirm } from "./adds";
import { focusNow } from "./focus";
import type { Task } from "../head/types";
import type { BankStatus } from "./bank";

/** An ask Claude brought in from Slack or mail (its link sits in the notes). */
export const isAsk = (t: Pick<Task, "notes">) => /📧 https?:\/\//.test(t.notes ?? "");

/** People to check in with: he's waiting on them and the day has come (Dec 26). */
export const checkIns = (tasks: Task[], day: string) => tasks.filter((t) => t.status === "open" && !!t.waiting?.followUp && t.waiting.followUp <= day);

export interface Needs { invites: number; confirms: number; bills: number; asks: number; waiting?: number; due?: number; abby?: number; dump: boolean }
export const needsCount = (n: Needs) => n.invites + n.confirms + n.bills + n.asks + (n.waiting ?? 0) + (n.due ?? 0) + (n.abby ?? 0) + (n.dump ? 1 : 0);

/** Asks for today: from Slack or mail, open, with no day yet or a day that's come. */
export function asksToday(tasks: Task[], day: string): number {
  return tasks.filter((t) => t.status === "open" && isAsk(t) && (!t.when || t.when <= day)).length;
}

export async function needsNow(day = todayKey(), nowMin = minutes(nowHHMM())): Promise<Needs> {
  const events = (await db.calendar.where("day").anyOf(day, addDays(day, 1)).toArray()) as CalEvent[];
  const picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
  const invites = toAnswer(events, picked, day, nowMin).length;
  const confirms = toConfirm(events, day, nowMin).length;
  const all = (await db.tasks.toArray()) as Task[];
  const asks = asksToday(all, day), waiting = checkIns(all, day).length;
  const due = all.filter((t) => t.status === "open" && !t.grocery && !t.someday && !!t.due && t.due <= day && !isAsk(t)).length; // due today, or late (Dec 29)
  let bills = 0;
  if (focusNow().bills) {
    try {
      const { openBills } = await import("./budget");
      bills = (await openBills(day)).length;
    } catch { bills = 0; }
  }
  let dump = false;
  try { dump = !!(localStorage.getItem("nest-dump-draft") || "").trim(); } catch { dump = false; }
  let abby = 0; // her questions on the sheet (Dec 31)
  if (focusNow().money) { const { waitingAsks } = await import("./sheet"); abby = waitingAsks(((await db.bank.get("status"))?.data as BankStatus | undefined)?.sheet).length; }
  return { invites, confirms, bills, asks, waiting, due, abby, dump };
}

type BadgeNav = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
let last = -1;
export async function showBadge(n: number): Promise<void> {
  const nav = navigator as BadgeNav;
  if (!nav.setAppBadge || n === last) return;
  last = n;
  try { if (n > 0) await nav.setAppBadge(n); else await nav.clearAppBadge?.(); } catch { /* not allowed yet (Buzz off) */ }
}

let started = false;
export function startBadge(): void {
  if (started || typeof navigator === "undefined" || !("setAppBadge" in navigator)) return;
  started = true;
  const refresh = () => void needsNow().then((x) => showBadge(needsCount(x))).catch(() => undefined);
  // Tasks, the calendar copy and bills change it; so does the clock (a new day) and coming back to the app.
  liveQuery(async () => { await db.tasks.count(); await db.calendar.count(); return Date.now(); }).subscribe({ next: refresh, error: () => undefined });
  document.addEventListener("visibilitychange", refresh); // back to the app, or leaving it: the number is right
  window.setInterval(refresh, 15 * 60_000);
}
