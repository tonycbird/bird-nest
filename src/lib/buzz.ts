/* What buzzes, and when. Picked by Anthony:
   1. Morning (Nov 19) — once, when his day starts (his time for that, 6:00 since Dec 30): the day's shape, and that it's open.
   2. Rest timer done (Body) — so the phone can be locked between sets.
   3. Shutdown — once each evening at his week's shutdown time (Head's time if the week is off),
      skipping off days, days with no shutdown (Saturday: he works till 8) and nights already shut down.
   4. Reminders (Dec 26) — a task with a time buzzes at that time. One that repeats, every time.
   6. Heads up (Dec 29) — anything with a due date, 7 days and 1 day before, at 8.
   5. Sync watch (Dec 26) — every good save sets one buzz two mornings out and takes back the last one. It only ever goes
      off when saving has stopped, once per stall. No helper needed: the phone sets its own alarm. */
import { liveQuery } from "dexie";
import * as C from "../head/core/clearhead.js";
import { db } from "./db";
import { HEAD_DEFAULTS } from "../head/store";
import { fitApi, fitState } from "../body/host";
import { cancelBuzz, onPushPrefs, pushPrefs, refreshPush, scheduleBuzz, type Buzz } from "./push";
import { blocksFor, dayShape, dowOf, loadWeek, type Week } from "./week";
import { dateDayBuzz, loadDateDay } from "./dateday";
import { shortTime } from "./time";
import { listBuzzes } from "./lists";
import { dayPrefs } from "./autofill";
import { dateBuzzes, dateStore } from "./dates";
import { upBuzzes, upStore } from "./headsup";
import { cloud } from "./sync";
import { CLOUD } from "./supabase";
import type { Task } from "../head/types";

interface ShutdownSettings { shutdownTime?: string; offDays?: number[]; lastShutdown?: string | null }

/** The next week of shutdown buzzes (pure, for tests). With his week, each day's own shutdown time. */
export function shutdownBuzzes(s: ShutdownSettings, today: string, now: number, days = 7, week?: Week | null): Buzz[] {
  const out: Buzz[] = [];
  const fallback = /^\d{2}:\d{2}$/.test(s.shutdownTime || "") ? s.shutdownTime! : "19:00";
  for (let i = 0; i < days; i++) {
    const d = C.addDays(today, i) as string;
    if (C.isOffDay(s, d)) continue;
    if (i === 0 && s.lastShutdown === today) continue;
    const time = week ? blocksFor(week, d).find((b) => b.key === "shutdown")?.start : fallback;
    if (!time) continue;
    const at = new Date(`${d}T${time}:00`).getTime();
    if (!(at > now + 60_000)) continue;
    // Sunday's is Plan your week (Dec 11): 10 minutes, and Perch sets up the week.
    out.push(dowOf(d) === 0
      ? { id: `shutdown:${d}`, at, title: "Plan your week", body: "10 minutes. Perch sets up your week.", tag: "shutdown", url: "/?open=week", ttl: 3600 }
      : { id: `shutdown:${d}`, at, title: "Close the day", body: "What got done, and what you want on tomorrow. Two minutes.", tag: "shutdown", url: "/?open=shutdown", ttl: 1800 });
  }
  return out;
}

/** The next week of morning buzzes: when his day starts, and what it holds (pure, for tests). */
export function morningBuzzes(week: Week, today: string, now: number, workoutOf: (day: string) => { title: string; start: string } | null, days = 7, wake = "06:00"): Buzz[] {
  const out: Buzz[] = [];
  for (let i = 0; i < days; i++) {
    const d = C.addDays(today, i) as string;
    if (!blocksFor(week, d).length) continue;
    const shape = dayShape(week, d, workoutOf(d), wake);
    const at = new Date(`${d}T${shape.at}:00`).getTime();
    if (!(at > now + 60_000)) continue;
    out.push({ id: `morning:${d}`, at, title: shape.title, body: shape.body, tag: "morning", url: "/?open=today", ttl: 3600 }); // his day, to look over; "Start your morning" is right at the top of it (Dec 30)
  }
  return out;
}

/** The rest buzz for a running Body timer, or null (Hold timers and short ones don't buzz). */
export function restBuzz(t: { on: boolean; end: number; label: string } | null, now: number): Buzz | null {
  if (!t || !t.on || t.label === "Hold" || t.end - now < 12_000) return null;
  const label = t.label || "Rest";
  return { id: "rest", at: t.end, title: `${label} done — go`, body: label === "Rest" ? "Time for your next set." : undefined, tag: "rest", url: "/?open=body", ttl: 120 };
}

/** A task with a time buzzes at that time (Dec 26: "remind me to salt the walks at 5" only made a task). The next week's,
    soonest first. Times Perch picked by itself are River blocks, not task times, so those stay quiet. (Pure, for tests.) */
export function taskBuzzes(tasks: (Pick<Task, "id" | "title" | "notes" | "when" | "time" | "status" | "grocery" | "someday"> & { repeat?: Task["repeat"] })[], today: string, now: number, max = 20): Buzz[] {
  const last = C.addDays(today, 7) as string;
  // One that repeats buzzes each time, even if he never ticked yesterday's (Dec 29: "every morning at 5" went quiet after the first).
  const daysOf = (t: (typeof tasks)[number]): string[] => t.repeat && t.repeat.freq !== "after" ? [...new Set([...(t.when! >= today ? [t.when!] : []), ...C.occurrencesBetween(t.repeat, t.when! > today ? t.when! : C.addDays(today, -1) as string, last, 5)])].sort().slice(0, 5) : [t.when!];
  return tasks.filter((t) => t.status === "open" && !t.grocery && !t.someday && !!t.when && (t.when >= today || !!t.repeat) && t.when <= last && /^\d{2}:\d{2}$/.test(t.time || ""))
    .flatMap((t) => daysOf(t).filter((d) => d >= today && d <= last).map((day) => ({ t, day, at: new Date(`${day}T${t.time}:00`).getTime() })))
    .filter((x) => x.at > now + 5_000)
    .sort((a, b) => a.at - b.at).slice(0, max)
    .map(({ t, day, at }) => {
      const note = (t.notes || "").split("\n").find((l) => l.trim() && !/https?:\/\//.test(l))?.trim() ?? "";
      return { id: day === t.when ? `task:${t.id}` : `task:${t.id}:${day}`.slice(0, 64), at, title: t.title.length > 58 ? t.title.slice(0, 56).replace(/\s+\S*$/, "") + "…" : t.title, body: note ? note.slice(0, 150) : `${shortTime(t.time!)}. You asked me to remind you.`, tag: `t${t.id}`.slice(0, 40), url: "/?open=today", ttl: 3600 };
    });
}

/** Two mornings after the last good save, at 9. (Pure, for tests.) */
export function syncBuzz(lastSync: string, now: number): Buzz[] {
  const t = Date.parse(lastSync);
  if (!Number.isFinite(t)) return [];
  const d = new Date(t), at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2, 9).getTime();
  if (at <= now + 60_000) return [];
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return [{ id: `sync:${day}`, at, title: `Perch hasn't saved since ${d.toLocaleDateString("en-US", { weekday: "long" })}`, body: "Open it for a second so your day is backed up and Claude can see it.", tag: "sync", url: "/?open=today", ttl: 14_400 }];
}

const readSig = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
const writeSig = (k: string, s: string) => { try { localStorage.setItem(k, s); } catch { /* storage blocked */ } };
let lastHead: ShutdownSettings | null = null;

/** Body's workout that day, for the morning words (null on a rest day or before Body is ready). */
function workoutOf(day: string): { title: string; start: string } | null {
  const api = fitApi();
  if (!api || !fitState.get().ready) return null;
  try {
    const p = api.plan(day);
    if (!p?.workout) return null;
    const starts = p.blocks.map((b) => b.start).filter((x): x is number => x != null);
    const m = starts.length ? Math.min(...starts) : 360;
    return { title: p.workout, start: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` };
  } catch { return null; }
}

async function usualWeek(): Promise<Week | null> {
  const day = (await db.settings.get("day"))?.value as { week?: boolean } | undefined;
  return day?.week === false ? null : loadWeek();
}

async function plan(prefix: string, items: Buzz[], force: boolean): Promise<void> {
  const key = `nest:push:${prefix}`;
  const sig = JSON.stringify(items.map((i) => [i.id, i.at, i.title, i.body]));
  if (!force && sig === readSig(key)) return;
  const ok = items.length ? await scheduleBuzz(items, `${prefix}:`) : await cancelBuzz([], `${prefix}:`);
  if (ok) writeSig(key, sig);
}

/** Send the week's morning and shutdown buzzes when they changed (a new day, a new time, shut down early). */
export async function syncShutdown(force = false): Promise<void> {
  const p = pushPrefs();
  if (!p.on) return;
  const s = lastHead ?? { ...HEAD_DEFAULTS, ...(((await db.settings.get("head"))?.value as ShutdownSettings | undefined) ?? {}) };
  const week = await usualWeek();
  const today = C.today() as string, now = Date.now(), prefs = await dayPrefs();
  await plan("shutdown", p.shutdown ? shutdownBuzzes(s, today, now, 7, week) : [], force);
  await plan("morning", (p.morning !== false || p.brief !== false) && week ? morningBuzzes(week, today, now, prefs.workout ? workoutOf : () => null, 7, prefs.wake) : [], force);
  await plan("dateday", dateDayBuzz(await loadDateDay(), today, now), force); // Date day, 9:00 that morning (Dec 15)
}

/** The reminders: planned again whenever a task's time, day or name changes, or it's checked off. */
export async function syncTaskBuzz(force = false): Promise<void> {
  const p = pushPrefs();
  if (!p.on) return;
  const tasks = p.tasks === false ? [] : await db.tasks.where("status").equals("open").filter((t) => !!t.time && !!t.when).toArray();
  await plan("task", taskBuzzes(tasks, C.today() as string, Date.now()), force);
  await plan("dates", dateBuzzes(await dateStore.all(), C.today() as string, Date.now()), force); // birthdays: a week ahead, and the day
  const due = await db.tasks.where("status").equals("open").filter((t) => !!t.due && !t.grocery && !t.someday).toArray(), projects = await db.projects.filter((x) => x.status === "active" && !!x.deadline).toArray();
  await plan("up", upBuzzes([...due, ...projects.map((x) => ({ id: x.id, title: x.name, due: x.deadline, when: null, createdAt: x.createdAt }))], C.today() as string, Date.now(), await upStore.all()), force); // heads up: 7 days and 1 day before (Dec 29)
  await plan("list", await listBuzzes(C.today() as string, Date.now()), force); // checklists, when they come up
}

/** The sync watch. A stall must not cancel its own alarm, so an old save plans nothing and leaves what's set alone. */
export async function syncWatch(force = false): Promise<void> {
  const p = pushPrefs(), c = cloud.get();
  if (!CLOUD || !p.on || !c.checked) return;
  if (!c.signedIn) { if (!c.lastSync) await plan("sync", [], force); return; }
  const items = syncBuzz(c.lastSync, Date.now());
  if (items.length) await plan("sync", items, force);
}

let started = false;
export function startBuzz(): void {
  if (started) return;
  started = true;

  // Rest timer: plan the buzz when it starts or moves (±15), cancel it when skipped or done.
  let planned = 0, deb = 0, wasReady = false;
  fitState.subscribe(() => {
    const st = fitState.get();
    if (st.ready && !wasReady) void syncShutdown(); // the morning words can name the workout now
    wasReady = st.ready;
    const p = pushPrefs();
    if (!p.on || !p.rest) return;
    const t = st.timer;
    const want = t && t.on && t.label !== "Hold" ? t.end : 0;
    if (want === planned) return;
    planned = want;
    window.clearTimeout(deb);
    deb = window.setTimeout(() => {
      const b = restBuzz(t, Date.now());
      void (b ? scheduleBuzz([b]) : cancelBuzz(["rest"]));
    }, 600);
  });

  // Morning + shutdown: when Head settings or his week change, and on every open.
  liveQuery(() => db.settings.get("head")).subscribe({
    next: (row) => { lastHead = { ...HEAD_DEFAULTS, ...((row?.value as ShutdownSettings | undefined) ?? {}) }; void syncShutdown(); },
    error: () => { /* keep going */ },
  });
  liveQuery(() => Promise.all([db.settings.get("week"), db.settings.get("day"), db.settings.get("dateday")])).subscribe({ next: () => void syncShutdown(), error: () => undefined });
  let taskDeb = 0;
  liveQuery(() => db.tasks.where("status").equals("open").filter((t) => !!t.time && !!t.when).toArray()).subscribe({
    next: () => { window.clearTimeout(taskDeb); taskDeb = window.setTimeout(() => void syncTaskBuzz(), 400); }, error: () => undefined });
  liveQuery(() => db.settings.where("key").startsWith("date:").toArray()).subscribe({
    next: () => { window.clearTimeout(taskDeb); taskDeb = window.setTimeout(() => void syncTaskBuzz(), 400); }, error: () => undefined });
  liveQuery(async () => [await db.tasks.where("status").equals("open").filter((t) => !!t.due).toArray(), await db.projects.filter((x) => !!x.deadline).toArray(), await upStore.all()]).subscribe({
    next: () => { window.clearTimeout(taskDeb); taskDeb = window.setTimeout(() => void syncTaskBuzz(), 400); }, error: () => undefined });
  liveQuery(() => db.settings.where("key").startsWith("list:").toArray()).subscribe({
    next: () => { window.clearTimeout(taskDeb); taskDeb = window.setTimeout(() => void syncTaskBuzz(), 400); }, error: () => undefined });
  let savedAt = "";
  cloud.subscribe(() => { const c = cloud.get(); if (c.checked && c.lastSync !== savedAt) { savedAt = c.lastSync; void syncWatch(); } });
  onPushPrefs(() => { void syncShutdown(true); void syncTaskBuzz(true); void syncWatch(true); if (!pushPrefs().rest) void cancelBuzz(["rest"]); });
  const opened = () => { if (document.visibilityState === "visible") { void refreshPush(); void syncShutdown(); void syncTaskBuzz(); } };
  document.addEventListener("visibilitychange", opened);
  window.setTimeout(opened, 2500);
}
