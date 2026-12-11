/* Dec 10: the assistant answers for him. Yes / Maybe / No on an invite, or "this one" when two meetings overlap,
   is one tap in Perch. The phone shows it right away (a No comes off the River), and sends it to Supabase a few
   seconds later (time for Undo). Claude's next calendar check sends it to Google (calendar_answers, 0007). */
import { useSyncExternalStore } from "react";
import { db, type CalEvent } from "./db";
import { CLOUD, supabase } from "./supabase";
import { minutes } from "./time";

export type Answer = "accepted" | "tentative" | "declined";
export interface Said { gid: string; day: string; title: string; answer: Answer; at: number; sent: boolean; ev?: CalEvent }
const LS = "nest:answers";
const KEEP_MS = 4 * 864e5;
const SEND_AFTER = 8000;

function load(): Said[] {
  try { return (JSON.parse(localStorage.getItem(LS) || "[]") as Said[]).filter((s) => s && s.gid && Date.now() - s.at < KEEP_MS); }
  catch { return []; }
}
let said = load();
const subs = new Set<() => void>();
function save(next: Said[]) {
  said = next;
  try { localStorage.setItem(LS, JSON.stringify(said)); } catch { /* storage blocked */ }
  subs.forEach((f) => f());
}
export const saidNow = () => said;
export const useSaid = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => said, () => said);

/** The Google event id (the phone keys calendar rows "id|day"). */
export const gidOf = (e: Pick<CalEvent, "id">) => e.id.split("|")[0];

/** Things that aren't meetings: a reminder with no length ("Expense Reports Due" 9:00–9:00). */
const isReminder = (e: CalEvent) => !e.all_day && !!e.start && !!e.end && e.end === e.start;
const span = (e: CalEvent) => { const s = minutes(e.start!); const t = e.end ? minutes(e.end) : s + 30; return { s, e: t > s ? t : s + 30 }; };

/** Invites he hasn't answered, today on (not over yet). */
export function toAnswer(events: CalEvent[], picked: Set<string>, today: string, nowMin: number): CalEvent[] {
  return events
    .filter((e) => e.rsvp === "needsAction" && !!e.calendar && picked.has(e.calendar) && e.day >= today && !isReminder(e))
    .filter((e) => e.day > today || e.all_day || !e.start || span(e).e > nowMin)
    .sort((a, b) => (a.day + (a.start ?? "")).localeCompare(b.day + (b.start ?? "")));
}

export interface Double { day: string; a: CalEvent; b: CalEvent }
/** Two of his meetings that overlap by 15 minutes or more (same rule as Supabase's double-booking buzz). */
export function doublesIn(events: CalEvent[], picked: Set<string>, today: string, nowMin: number): Double[] {
  const mine = events.filter((e) => !e.all_day && !!e.start && !!e.calendar && picked.has(e.calendar) && e.rsvp !== "declined" && e.day >= today && !isReminder(e));
  const out: Double[] = [];
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const a = mine[i], b = mine[j];
    if (a.day !== b.day || gidOf(a) === gidOf(b)) continue;
    const x = span(a), y = span(b);
    const end = Math.min(x.e, y.e);
    if (end - Math.max(x.s, y.s) < 15) continue;
    if (a.day === today && end <= nowMin) continue;
    out.push(x.s <= y.s ? { day: a.day, a, b } : { day: a.day, a: b, b: a });
  }
  return out.sort((p, q) => (p.day + p.a.start).localeCompare(q.day + q.a.start));
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Answer one meeting. The phone shows it now; Supabase gets it in a few seconds. Returns Undo. */
export async function answer(e: CalEvent, a: Answer): Promise<() => Promise<void>> {
  const gid = gidOf(e);
  const before = said.find((s) => s.gid === gid && s.day === e.day);
  const row = await db.calendar.get(e.id);
  save([...said.filter((s) => !(s.gid === gid && s.day === e.day)), { gid, day: e.day, title: e.title, answer: a, at: Date.now(), sent: false, ev: row ?? e }]);
  if (a === "declined") await db.calendar.delete(e.id); // off the River at once (autofill takes the block off)
  else await db.calendar.update(e.id, { rsvp: a });
  clearTimeout(timer);
  timer = setTimeout(() => void flushAnswers().catch(() => 0), SEND_AFTER);
  return async () => {
    const now = said.find((s) => s.gid === gid && s.day === e.day);
    if (now && !now.sent) save([...said.filter((s) => s !== now), ...(before ? [before] : [])]);
    if (row) await db.calendar.put(row);
  };
}

/** Send what's waiting (when signed in and online). Kept and tried again on the next sync otherwise. */
export async function flushAnswers(): Promise<number> {
  const waiting = said.filter((s) => !s.sent);
  if (!waiting.length || !CLOUD || !navigator.onLine) return 0;
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return 0;
  let n = 0;
  for (const s of waiting) {
    const { error } = await supabase.from("calendar_answers").insert({ google_id: s.gid, day: s.day, title: s.title.slice(0, 160), answer: s.answer });
    if (error) break; // before 0007, or offline: try again later
    save(said.map((x) => (x === s ? { ...x, sent: true } : x)));
    n++;
  }
  return n;
}

/** The calendar copy from Supabase, with his answers that haven't reached Google yet laid over it.
    Answers drop off once the copy shows them (or after 4 days). */
export function laySaid(events: CalEvent[]): CalEvent[] {
  if (!said.length) return events;
  const byKey = new Map(said.map((s) => [`${s.gid}|${s.day}`, s]));
  const settled = new Set<Said>();
  const out: CalEvent[] = [];
  const present = new Set<string>();
  for (const e of events) {
    const s = byKey.get(`${gidOf(e)}|${e.day}`);
    present.add(`${gidOf(e)}|${e.day}`);
    if (!s) { out.push(e); continue; }
    if (s.sent && (e.rsvp === s.answer)) settled.add(s);
    if (s.answer === "declined") continue;
    out.push({ ...e, rsvp: s.answer });
  }
  for (const s of said) if (s.sent && s.answer === "declined" && !present.has(`${s.gid}|${s.day}`)) settled.add(s); // Google has it: gone from the copy
  if (settled.size) save(said.filter((s) => !settled.has(s)));
  return out;
}
