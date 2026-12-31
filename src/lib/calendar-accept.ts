import { db, type CalEvent } from "./db";
import { addBlock, type Undo } from "./river";
import { minutes } from "./time";
import { nameCut } from "./text";
import * as H from "../head/store";
import { taskIcon } from "../ui/colors";

/* Calendar items Claude copies in are only suggestions: most of them aren't Anthony's to do
   (someone's sabbatical, a day off, an on-call slot). They sit on Today as small faded lines until
   he holds one down to accept it. Then it becomes his own: a River block at its time, or, for an
   all-day item, a task that day. Taking the block off the River (or deleting the task) un-accepts it. */

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Make a calendar item Anthony's own. Returns Undo. */
export async function acceptEvent(e: CalEvent): Promise<Undo> {
  const title = e.title.trim() || "Calendar";
  if (e.all_day || !e.start) {
    const t = await H.createTask({ title, when: e.day, notes: "From your calendar." });
    await H.updateTask(t.id, { calId: e.id });
    return async () => { await H.deleteTask(t.id); };
  }
  const w = calShape(e)!;
  const { id, undo } = await addBlock({
    day: e.day, start: w.start, end: w.end, kind: "life", icon: taskIcon(title, "calendar"), title: w.title,
    steps: [], source_type: "calendar", source_id: e.id,
  });
  await db.blocks.update(id, { cal_sig: sigOf(w) });
  return undo;
}

/** Where and what a timed calendar item is on the River. */
export function calShape(e: CalEvent): { start: string; end: string; title: string } | null {
  if (e.all_day || !e.start) return null;
  const s = minutes(e.start);
  return { start: e.start, end: e.end && minutes(e.end) > s ? e.end : hhmm(s + 30), title: nameCut(e.title.trim() || "Calendar") };
}
const sigOf = (w: { start: string; end: string | null; title: string }) => `${w.start}|${w.end ?? ""}|${w.title}`;

/** A meeting that moved or was renamed in his calendar moves on the River too, unless he changed or ticked
    the block himself (Dec 2: "missing meetings": the River kept the old time). Returns how many moved. */
export async function followCalendar(day: string, events: CalEvent[]): Promise<number> {
  let n = 0;
  const blocks = (await db.blocks.where("day").equals(day).toArray()).filter((b) => !b.deleted_at && b.source_type === "calendar" && b.status === "open" && b.source_id);
  for (const b of blocks) {
    const e = events.find((x) => x.id === b.source_id);
    const w = e && calShape(e);
    if (!w) continue;
    const mine = sigOf(b);
    const untouched = b.cal_sig != null ? mine === b.cal_sig : b.created_at === b.updated_at; // older blocks: never edited
    if (!untouched) continue;
    const next = sigOf(w);
    if (next === mine) { if (b.cal_sig == null) await db.blocks.update(b.id, { cal_sig: next }); continue; }
    await db.blocks.update(b.id, { start: w.start, end: w.end, title: w.title, cal_sig: next, updated_at: new Date().toISOString() });
    n++;
  }
  return n;
}

export const GONE = "gone";
/** A meeting that's gone from his calendar (canceled, declined, moved to another day) comes off the River too,
    unless he changed or ticked the block (Dec 9: the secretary keeps the day true). Returns how many came off. */
export async function dropGone(day: string, events: CalEvent[]): Promise<number> {
  if (!(await db.calendar.count())) return 0; // no calendar copy at all yet: never guess
  const ids = new Set(events.map((e) => e.id));
  const t = new Date().toISOString();
  let n = 0;
  for (const b of await db.blocks.where("day").equals(day).toArray()) {
    if (b.deleted_at || b.source_type !== "calendar" || b.status !== "open" || !b.source_id || ids.has(b.source_id)) continue;
    if (b.cal_sig == null || b.cal_sig !== sigOf(b)) continue; // he changed it: it's his now
    await db.blocks.update(b.id, { deleted_at: t, updated_at: t, cal_sig: GONE });
    n++;
  }
  return n;
}
/** The same meeting back on his calendar: its block comes back (only one Perch took off itself). */
export async function reviveGone(e: CalEvent): Promise<boolean> {
  const w = calShape(e);
  if (!w) return false;
  const b = (await db.blocks.where("day").equals(e.day).toArray()).find((x) => x.source_type === "calendar" && x.source_id === e.id && x.deleted_at && x.cal_sig === GONE);
  if (!b) return false;
  await db.blocks.update(b.id, { deleted_at: null, start: w.start, end: w.end, title: w.title, cal_sig: sigOf(w), updated_at: new Date().toISOString() });
  return true;
}

/** Which of a day's calendar items are already accepted (a live block, or a task that came from it). */
export async function acceptedOn(day: string): Promise<Set<string>> {
  const out = new Set<string>();
  for (const b of await db.blocks.where("day").equals(day).toArray()) if (!b.deleted_at && b.source_type === "calendar" && b.source_id) out.add(b.source_id);
  for (const t of await db.tasks.where("when").equals(day).toArray()) { const id = (t as { calId?: string | null }).calId; if (id) out.add(id); }
  return out;
}
