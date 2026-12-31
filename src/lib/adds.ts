/* Plans he makes in Perch go on his Google Calendar (Dec 11). His pick: "Onto Google Calendar". Google stays the one
   calendar; Perch adds to it. The phone shows the plan at once (on Today and the River), sends it to Supabase a few
   seconds later (time for Undo), and Claude's next calendar check adds it to Google (calendar_adds, migration 0009)
   and marks it done. When the calendar copy brings it back from Google, the phone's own copy steps aside.
   The same shape as his invite answers (answers.ts). */
import { getMark, setMark } from "./marks";
import { useSyncExternalStore } from "react";
import { db, type CalEvent } from "./db";
import { CLOUD, supabase } from "./supabase";
import { addDays, minutes, today as todayKey } from "./time";
import { dayPrefs, pickedCalendars, calendarNames } from "./autofill";
import { gidOf } from "./answers";
import type { Plan } from "./plan-words";

export interface Add extends Plan {
  id: string; at: number;
  sent: boolean;                       // in Supabase
  status: "pending" | "done" | "failed" | "canceled";
  gid: string | null;                  // Google's id once added
  note: string | null;
  confirmed?: boolean;                 // "confirm with Marty" done
}
const LS = "nest:adds";
const SEND_AFTER = 8000;
export const MAIN_CAL = "anthony@theheart.online";

function load(): Add[] {
  try { return (JSON.parse(localStorage.getItem(LS) || "[]") as Add[]).filter((a) => a && a.id && a.day >= addDays(todayKey(), -2)); }
  catch { return []; }
}
let adds = load();
const subs = new Set<() => void>();
function save(next: Add[]) {
  adds = next;
  try { localStorage.setItem(LS, JSON.stringify(adds)); } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
export const addsNow = () => adds;
export const useAdds = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => adds, () => adds);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(16)}-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`);

/** Which of his calendars a plan goes on (the one his meetings land on). */
export async function mainCalendar(): Promise<string> {
  const names = calendarNames(await db.calendar.toArray());
  const picked = [...pickedCalendars(await dayPrefs(), names)];
  return picked.find((n) => n === MAIN_CAL) ?? picked.find((n) => /anthony/i.test(n)) ?? MAIN_CAL;
}
export const localId = (a: Pick<Add, "id" | "day">) => `perch:${a.id}|${a.day}`;
const eventOf = (a: Add, calendar: string): CalEvent =>
  ({ id: localId(a), day: a.day, start: a.start, end: a.end, title: a.title, all_day: !a.start, calendar, rsvp: "accepted", location: a.place, drive: null });

/** Something already on the calendar at that time (his own, not declined). */
export async function clashWith(p: Plan): Promise<CalEvent | null> {
  if (!p.start) return null;
  const s = minutes(p.start), e = p.end ? minutes(p.end) : s + 60;
  // Only the calendars he picked: a church-wide one he can see isn't his time (Dec 29: "that's during Heart Youth Church").
  const picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
  const same = (await db.calendar.where("day").equals(p.day).toArray()).filter((x) => !x.all_day && x.start && x.rsvp !== "declined" && !x.id.startsWith("perch:") && (!x.calendar || picked.has(x.calendar)));
  return same.find((x) => { const xs = minutes(x.start!), xe = x.end && x.end !== x.start ? minutes(x.end) : xs + 30; return Math.min(e, xe) - Math.max(s, xs) >= 15; }) ?? null;
}

/** The same plan, already there: by name, today or later, the nearest day first. `add`: one Perch made that isn't on Google yet. */
export interface Twin { title: string; day: string; start: string | null; end: string | null; place: string | null; who: string | null; add?: string }
const plainName = (t: string) => t.toLowerCase().replace(/\b(?:the|a|an|my|our)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
export async function twinsOf(p: Pick<Plan, "title" | "day">): Promise<Twin[]> {
  const name = plainName(p.title), today = todayKey(), far = (d: string) => Math.abs(Date.parse(d) - Date.parse(p.day));
  const mine: Twin[] = adds.filter((a) => a.status === "pending" && !a.gid && a.day >= today && plainName(a.title) === name).map((a) => ({ title: a.title, day: a.day, start: a.start, end: a.end, place: a.place, who: a.who, add: a.id }));
  const picked = pickedCalendars(await dayPrefs(), calendarNames(await db.calendar.toArray()));
  const his: Twin[] = (await db.calendar.where("day").aboveOrEqual(today).toArray()).filter((e) => !e.id.startsWith("perch:") && e.rsvp !== "declined" && (!e.calendar || picked.has(e.calendar)) && plainName(e.title) === name).map((e) => ({ title: e.title, day: e.day, start: e.start, end: e.end, place: e.location ?? null, who: null }));
  return [...mine, ...his].sort((x, y) => far(x.day) - far(y.day));
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** A plan onto his calendar: on the phone now, to Google at the next check. Returns Undo. */
export async function addPlan(p: Plan): Promise<{ add: Add; undo: () => Promise<void> }> {
  const a: Add = { ...p, id: uid(), at: Date.now(), sent: false, status: "pending", gid: null, note: null };
  save([...adds, a]);
  await db.calendar.put(eventOf(a, await mainCalendar()));
  clearTimeout(timer);
  timer = setTimeout(() => void flushAdds().catch(() => 0), SEND_AFTER);
  return { add: a, undo: async () => { await takeOff(a); } };
}
async function takeOff(a: Add) {
  const now = adds.find((x) => x.id === a.id);
  if (now?.sent && now.status === "pending") save(adds.map((x) => (x.id === a.id ? { ...x, status: "canceled" as const } : x)));
  else save(adds.filter((x) => x.id !== a.id));
  await db.calendar.delete(localId(a));
  void flushAdds().catch(() => 0);
}
/** "Cancel the haircut" (Dec 26), before Claude has put it on Google. The undo makes the plan again. */
/** Put back after an undo, a plan has a new id. The card that names the old one still finds it. */
const again = new Map<string, string>();
export function addById(id: string): Add | undefined { let k = id; for (let n = 0; n < 50 && again.has(k); n++) k = again.get(k)!; return adds.find((x) => x.id === k); }
export async function cancelAdd(id: string): Promise<() => Promise<void>> {
  const a = addById(id);
  if (!a) return async () => undefined;
  await takeOff(a);
  return async () => { const { add } = await addPlan({ title: a.title, day: a.day, start: a.start, end: a.end, place: a.place, who: a.who }); again.set(a.id, add.id); };
}

/** Send what's waiting, and take back what he undid (when signed in and online). Tried again on the next sync. */
export async function flushAdds(): Promise<number> {
  if (!CLOUD || !navigator.onLine) return 0;
  const toSend = adds.filter((a) => !a.sent && a.status === "pending");
  const toCancel = adds.filter((a) => a.sent && a.status === "canceled");
  if (!toSend.length && !toCancel.length) return 0;
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return 0;
  let n = 0;
  for (const a of toSend) {
    const { error } = await supabase.from("calendar_adds").insert({
      id: a.id, title: a.title.slice(0, 160), day: a.day, start_time: a.start, end_time: a.end, all_day: !a.start,
      location: a.place?.slice(0, 200) ?? null, with_whom: a.who?.slice(0, 80) ?? null,
    });
    if (error && !/duplicate key/i.test(error.message)) break; // before 0009, or offline: try again later
    save(adds.map((x) => (x.id === a.id ? { ...x, sent: true } : x)));
    n++;
  }
  for (const a of toCancel) {
    const { error } = await supabase.from("calendar_adds").update({ status: "canceled" }).eq("id", a.id).eq("status", "pending");
    if (error) break;
    save(adds.filter((x) => x.id !== a.id));
  }
  return n;
}

/** Bring down what Claude did with them: added (with Google's id) or not (with why). */
export async function pullAdds(): Promise<void> {
  const ids = adds.filter((a) => a.sent && a.status === "pending").map((a) => a.id);
  if (!ids.length || !CLOUD) return;
  const r = await supabase.from("calendar_adds").select("id,status,google_id,note").in("id", ids);
  if (r.error) return; // before 0009: quietly later
  const rows = (r.data ?? []) as { id: string; status: Add["status"]; google_id: string | null; note: string | null }[];
  const failed: Add[] = [];
  save(adds.map((a) => {
    const row = rows.find((x) => x.id === a.id);
    if (!row || row.status === a.status) return a;
    const next = { ...a, status: row.status, gid: row.google_id, note: row.note };
    if (row.status === "failed") failed.push(next);
    return next;
  }));
  if (failed.length) {
    const { tell } = await import("./talk");
    for (const a of failed) tell(`I couldn't put “${a.title}” on your Google Calendar${a.note ? ` (${a.note})` : ""}. It's still on Perch.`);
  }
}

/** The calendar copy from Supabase, with his plans that aren't back from Google yet laid over it.
    Once Google's copy is there (same id, or same title, day and time), the phone's own copy steps aside. */
export function layAdds(events: CalEvent[], calendar: string): CalEvent[] {
  const out = [...events];
  for (const a of adds) {
    if (a.status === "canceled" || a.status === "failed" && a.day < todayKey()) continue;
    const back = events.some((e) => (a.gid && gidOf(e) === a.gid) || (e.day === a.day && e.title.trim().toLowerCase() === a.title.trim().toLowerCase() && (e.start ?? null) === a.start));
    if (!back) out.push(eventOf(a, calendar));
  }
  return out;
}

/* ---------- people: "confirm with Marty?" the day before ---------- */
export interface Confirm { key: string; title: string; who: string | null; day: string; start: string | null; place: string | null; phone: string | null }
const PHONE = /(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/;
const doneKeys = (): string[] => { try { return JSON.parse(getMark("confirmed") || "[]") as string[]; } catch { return []; } };
export function markConfirmed(key: string) {
  setMark("confirmed", JSON.stringify([...doneKeys().filter((k) => k !== key), key].slice(-60)));
  subs.forEach((f) => f());
}
/** Plans with someone, tomorrow (from noon today) or later today: confirm the day before.
    His own plans with a person, and calendar events with a phone number in the title ("Rowlinn Steinmetz - 2089642608"). */
export function toConfirm(events: CalEvent[], today: string, nowMin: number): Confirm[] {
  const tomorrow = addDays(today, 1);
  const done = new Set(doneKeys());
  const out: Confirm[] = [];
  const soon = (day: string, start: string | null) => (day === tomorrow && nowMin >= 12 * 60) || (day === today && (!start || minutes(start) > nowMin + 30));
  for (const a of adds) {
    if (a.status === "canceled" || !a.who || a.confirmed || !soon(a.day, a.start)) continue;
    const key = `add:${a.id}`;
    if (!done.has(key)) out.push({ key, title: a.title, who: a.who, day: a.day, start: a.start, place: a.place, phone: null });
  }
  for (const e of events) {
    const m = PHONE.exec(e.title);
    if (!m || e.rsvp === "declined" || !soon(e.day, e.start)) continue;
    const key = `cal:${gidOf(e)}:${e.day}`;
    if (done.has(key) || out.some((c) => c.title === e.title)) continue;
    const who = e.title.slice(0, m.index).replace(/[-–·:,\s]+$/, "").trim() || null;
    out.push({ key, title: who ?? e.title, who, day: e.day, start: e.start, place: e.location ?? null, phone: m[1] + m[2] + m[3] });
  }
  return out.sort((x, y) => (x.day + (x.start ?? "")).localeCompare(y.day + (y.start ?? "")));
}
export const useConfirmKeys = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => getMark("confirmed"), () => "");
