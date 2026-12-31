/* Phase 7 · the day fills itself. No more approving Claude's ideas one by one:
   - Claude's useful finds go straight in: a task from mail lands in the Head Inbox, groceries on the list.
     The rest (a whole-day plan, recaps, gym bookings…) is set aside quietly; Perch builds the day itself.
   - Events from the calendars he picks become River blocks by themselves.
   - What's real in his usual week (src/lib/week.ts) goes in: Work, the drives, home. Extras wait for his yes (Dec 30).
   - Body's workout only when he's switched it on ("workouts on"); it's off until he does.
   - A meeting on the gym, study or a drive moves that block to open time (src/lib/fit-around.ts, Dec 9).
   Each lands once: anything he takes off the River stays off (its deleted copy remembers). */
import { liveQuery } from "dexie";
import { db, type CalEvent, type Proposal } from "./db";
import { approve, decline } from "./apply";
import { acceptEvent, dropGone, followCalendar, reviveGone } from "./calendar-accept";
import { addDays, today } from "./time";
import { fitApi, fitState } from "../body/host";
import { putPlanOnRiver } from "../body/river-body";
import { fillWeek, loadWeek } from "./week";
import { fitAround } from "./fit-around";
import { placeDrives } from "./drives";
import { groceryOn } from "./focus";
import { caughtUp } from "./sync";
import { startAsking } from "./extras";
import { activePlans } from "./study";

/** What goes in by itself. Everything else Claude suggests is set aside. */
export const AUTO_APPLY = new Set(["task", "grocery", "ramble_split"]);

/** meetBuzz (Dec 11): a buzz 10 minutes before each of his meetings (Supabase reads it: 0009). wake (Dec 30): "I begin my day around 6am now." */
export interface DayPrefs { workout: boolean; calendars: string[] | null; week: boolean; meetBuzz: boolean; wake: string }
export const DAY_DEFAULTS: DayPrefs = { workout: false, calendars: null, week: true, meetBuzz: true, wake: "06:00" };
export async function dayPrefs(): Promise<DayPrefs> {
  return { ...DAY_DEFAULTS, ...(((await db.settings.get("day"))?.value as Partial<DayPrefs> | undefined) ?? {}) };
}

/** The calendars that flow in by themselves: his pick, else the ones that look like his own. */
export function pickedCalendars(prefs: DayPrefs, names: string[]): Set<string> {
  if (prefs.calendars) return new Set(prefs.calendars);
  return new Set(names.filter((n) => /anthony|tony|bird/i.test(n)));
}
export const calendarNames = (events: CalEvent[]) => [...new Set(events.map((e) => e.calendar).filter((n): n is string => !!n))].sort();

let settling = false;
/** Claude's pending suggestions: the useful ones applied, the rest set aside. Quiet either way. */
export async function settleProposals(): Promise<number> {
  if (settling) return 0;
  settling = true;
  let n = 0;
  try {
    await caughtUp();
    const pending: Proposal[] = await db.proposals.where("status").equals("pending").toArray();
    for (const p of pending) {
      try {
        if (!p.needs_google && AUTO_APPLY.has(p.kind) && (p.kind !== "grocery" || groceryOn())) { await approve(p); n++; } // groceries wait (Dec 9)
        else await decline(p);
      } catch { await decline(p).catch(() => undefined); } // can't be done here (no grocery list yet…): set aside, never stuck
    }
  } finally { settling = false; }
  return n;
}

/** Has this ever been placed on that day (even if he took it off since)? */
async function placedBefore(day: string, type: "workout" | "calendar", id?: string): Promise<boolean> {
  return (await db.blocks.where("day").equals(day).toArray()).some((b) => b.source_type === type && (id == null || b.source_id === id));
}

/** A gym day's workout, on the River by itself. Rest days stay clear. */
export async function fillWorkout(day: string): Promise<number> {
  if (!(await dayPrefs()).workout) return 0;
  const api = fitApi();
  if (!api || !fitState.get().ready) return 0;
  if (await placedBefore(day, "workout")) return 0;
  let plan;
  try { plan = api.plan(day); } catch { return 0; }
  if (!plan || !plan.workout || !plan.blocks.some((b) => b.steps.length)) return 0;
  await putPlanOnRiver(plan);
  return plan.blocks.length;
}

/** His own calendar's timed events, on the River by themselves. */
export async function fillCalendar(day: string): Promise<number> {
  const events = await db.calendar.where("day").equals(day).toArray();
  await dropGone(day, events); // canceled or declined: off the River
  if (!events.length) return 0;
  await followCalendar(day, events);
  const picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
  let n = 0;
  for (const e of events) {
    if (e.all_day || !e.start || !e.calendar || !picked.has(e.calendar)) continue;
    if (await reviveGone(e)) { n++; continue; }
    if (await placedBefore(day, "calendar", e.id)) continue;
    await acceptEvent(e);
    n++;
  }
  return n;
}

/** When Body's workout starts that day ("06:00"); null on a rest day; undefined while Body is still starting. */
function gymStart(day: string): string | null | undefined {
  const api = fitApi();
  if (!api || !fitState.get().ready) return undefined;
  try {
    const plan = api.plan(day);
    if (!plan?.workout) return null;
    const starts = plan.blocks.map((b) => b.start).filter((x): x is number => x != null);
    return starts.length ? hhmmOf(Math.min(...starts)) : null;
  } catch { return undefined; }
}
const hhmmOf = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** His usual week on the River (today and tomorrow), unless he turned it off. */
export async function fillUsual(day: string): Promise<number> {
  const prefs = await dayPrefs();
  if (!prefs.week) return 0;
  // A paper with evenings planned: Study is part of that day, he asked for it when he made the plan.
  const also = (await activePlans(day).catch(() => [])).some((p) => p.due > day) ? ["study"] : [];
  return fillWeek(day, prefs.workout ? gymStart(day) : null, await loadWeek(), also); // no workout on the River → no drive to the gym either
}

/** One day, laid out: the workout, his calendar, the drives, his usual week. Asked twice, it adds nothing. */
async function layOut(day: string): Promise<void> {
  await fillWorkout(day).catch(() => 0); await fillCalendar(day).catch(() => 0); await placeDrives(day).catch(() => 0); await fillUsual(day).catch(() => 0);
  await fitAround(day).catch(() => 0); // the gym, study and drives step around meetings (and back when they go)
}
/** He says something about a day further on ("skip the gym Friday"): it's laid out now, so there's a gym to skip (Dec 30: "I don't see gym
    on Friday's day"). When that day comes, it's as he left it. */
export async function dayReady(day: string): Promise<void> {
  if (day <= addDays(today(), 1) || day > addDays(today(), 60) || (await db.blocks.where("day").equals(day).filter((b) => b.source_type === "week" || b.source_type === "workout").count())) return;
  await layOut(day);
}

let running = false, again = false;
export async function fillDays(): Promise<void> {
  if (running) { again = true; return; }
  running = true;
  try {
    await caughtUp(); // the other device may have laid out today already
    await (await import("./cleanup")).openHandOnce().catch(() => 0); // once: the day opens up (Dec 30)
    do {
      again = false;
      const t = today(), { placeTimedTasks } = await import("../head/river-bridge");
      for (const day of [t, addDays(t, 1)]) { await layOut(day); await placeTimedTasks(day).catch(() => 0); } // things with a time of their own sit at it; the rest stay loose (Dec 30)
      await startAsking(t).catch(() => undefined);
    } while (again);
  } finally { running = false; }
}

let started = false;
export function startAutofill(): void {
  if (started) return;
  started = true;
  let t = 0;
  const soon = () => { window.clearTimeout(t); t = window.setTimeout(() => void fillDays(), 400); };
  let wasReady = false;
  fitState.subscribe(() => { const r = fitState.get().ready; if (r && !wasReady) soon(); wasReady = r; });
  // Any change to the calendar (a new meeting, a moved or renamed one), not just a different count.
  liveQuery(async () => (await db.calendar.toArray()).map((e) => `${e.id}${e.start}${e.end}${e.title}${e.drive ?? ""}`).join()).subscribe({ next: soon, error: () => undefined });
  liveQuery(() => db.settings.get("day")).subscribe({ next: soon, error: () => undefined });
  liveQuery(() => db.settings.get("week")).subscribe({ next: soon, error: () => undefined });
  liveQuery(async () => (await db.settings.where("key").startsWith("study:").toArray()).map((x) => x.key + x.updated_at).join()).subscribe({ next: soon, error: () => undefined }); // a new study plan: tonight has Study
  liveQuery(async () => (await db.tasks.where("when").equals(addDays(today(), 1)).filter((x) => !!x.time && x.status === "open").primaryKeys()).join()).subscribe({ next: soon, error: () => undefined }); // a time tomorrow, said today
  liveQuery(() => db.proposals.where("status").equals("pending").count()).subscribe({ next: (n) => { if (n) void settleProposals(); }, error: () => undefined });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });
  soon();
}
