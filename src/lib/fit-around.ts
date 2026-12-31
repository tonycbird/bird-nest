/* Perch moves his routine around meetings (Dec 9, his pick: "Tell me + move my routine").
   When a meeting from his calendar lands on the gym, study or a drive, that block moves to the nearest open
   time the same day: the gym (drive + workout together) and study to the closest free stretch, the drive in
   to just before the meeting, the drive home to just after. If the meeting goes away or moves off, the block
   goes back. Perch never touches his Google Calendar, and never moves a block he changed or started himself. */
import { db, nowISO, type Block } from "./db";
import { freeIn, type Span } from "./slots";
import { endOf, startMin } from "./coach";
import { weekKeyOf } from "./week";
import { minutes, nowHHMM, shortTime, today } from "./time";
import { toast } from "./toast";

/** Where a block sat before Perch moved it, and how Perch left it (same as now → he hasn't touched it since). */
export interface Fit { start: string; end: string | null; sig: string; for?: string | null }
type Unit = "gym" | "study" | "drive-in" | "drive-home";
export type FitBlock = Pick<Block, "id" | "start" | "end" | "status" | "source_type" | "source_id" | "deleted_at" | "created_at" | "updated_at" | "title"> & { shift?: Fit | null; started?: boolean; loose?: Block["loose"] };
export interface FitChange { id: string; start: string; end: string | null; shift: Fit; unit: Unit; back: boolean; around: string | null }

/* What a moved block may sit on: a day off is open time; the drives may run into family time (he's not home yet).
   Work and handyman jobs are not open: no gym or study in the middle of work. */
const OPEN_FOR: Record<Unit, Set<string>> = {
  gym: new Set(["dayoff"]), study: new Set(["dayoff"]),
  "drive-in": new Set(["dayoff", "family"]), "drive-home": new Set(["dayoff", "family"]),
};
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const sigOf = (b: { start: string; end: string | null }) => `${b.start}|${b.end ?? ""}`;
const live = (b: FitBlock) => !b.deleted_at && b.status !== "skipped" && !b.loose; // with no clock, there's nothing to move
const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

export function unitOf(b: Pick<Block, "source_type" | "source_id">): Unit | null {
  if (b.source_type === "workout") return "gym";
  const k = weekKeyOf(b);
  return k === "gym" || k === "study" || k === "drive-in" || k === "drive-home" ? k : null;
}

/** Is this block still Perch's to move? Open, not started, and unchanged since Perch placed (or last moved) it. */
function ours(b: FitBlock): boolean {
  if (b.status !== "open" || b.started) return false;
  return b.shift ? sigOf(b) === b.shift.sig : b.created_at === b.updated_at;
}

/** The best new start for a stretch of `len` minutes, or null. Drives keep their side of the meeting. */
function slotFor(unit: Unit, from: number, len: number, gaps: Span[], before: number, after: number): number | null {
  let best: number | null = null;
  for (const g of gaps) {
    if (g.to - g.from < len) continue;
    if (unit === "drive-in") {
      const s = Math.min(g.to, before) - len; // end right as the meeting starts, or earlier
      if (s >= g.from && (best == null || s > best)) best = s;
    } else if (unit === "drive-home") {
      const s = Math.max(g.from, after); // leave right after the meeting, or later
      if (s + len <= g.to && (best == null || s < best)) best = s;
    } else {
      const s = Math.min(Math.max(from, g.from), g.to - len);
      if (best == null || Math.abs(s - from) < Math.abs(best - from) || (Math.abs(s - from) === Math.abs(best - from) && s > best)) best = s;
    }
  }
  return best;
}

/** What should move (pure, for tests). `now` in minutes for today (blocks starting within 5 minutes stay put), null for another day. */
export function planFit(blocks: FitBlock[], now: number | null): FitChange[] {
  const all = blocks.filter(live);
  const meetings = all.filter((b) => b.source_type === "calendar").map((b) => ({ from: startMin(b), to: endOf(b), title: b.title }));
  const units = new Map<Unit, FitBlock[]>();
  for (const b of all) { const u = unitOf(b); if (u && b.status === "open") units.set(u, [...(units.get(u) ?? []), b]); }
  const wind = all.find((b) => weekKeyOf(b) === "wind");
  const day: Span = { from: 5 * 60, to: wind ? startMin(wind) : 21 * 60 + 30 };
  const out: FitChange[] = [];

  for (const [unit, list] of units) {
    if (!list.every(ours)) continue;
    const span = { from: Math.min(...list.map(startMin)), to: Math.max(...list.map(endOf)) };
    const busy = all.filter((b) => !list.includes(b) && !OPEN_FOR[unit].has(weekKeyOf(b) ?? "") && b.status !== "done").map((b) => ({ from: startMin(b), to: endOf(b) }))
      .concat(out.map((c) => ({ from: minutes(c.start), to: c.end ? minutes(c.end) : minutes(c.start) + 30 }))); // what already moved this round
    const hits = meetings.filter((m) => overlaps(m, span));
    const late = (s: number) => now != null && s <= now + 5;

    if (hits.length) {
      if (late(span.from)) continue;
      const before = Math.min(...hits.map((m) => m.from)), after = Math.max(...hits.map((m) => m.to));
      const s = slotFor(unit, span.from, span.to - span.from, freeIn(day, busy), before, after);
      if (s == null || s === span.from || late(s)) continue;
      const d = s - span.from;
      for (const b of list) {
        const ns = hhmm(startMin(b) + d), ne = b.end ? hhmm(endOf(b) + d) : null;
        const home = b.shift ?? { start: b.start, end: b.end, sig: "" };
        out.push({ id: b.id, start: ns, end: ne, unit, back: false, around: hits[0].title, shift: { start: home.start, end: home.end, sig: sigOf({ start: ns, end: ne }), for: hits[0].title } });
      }
      continue;
    }
    // No meeting on it now. If Perch moved it earlier, and its own time is clear again, it goes back.
    if (!list.some((b) => b.shift && b.shift.start !== b.start)) continue;
    const home = { from: Math.min(...list.map((b) => minutes(b.shift?.start ?? b.start))), to: Math.max(...list.map((b) => (b.shift ? endOf(b.shift) : endOf(b)))) };
    if (late(home.from) || late(span.from) || busy.some((x) => overlaps(x, home))) continue;
    for (const b of list) {
      const ns = b.shift?.start ?? b.start, ne = b.shift ? b.shift.end : b.end;
      out.push({ id: b.id, start: ns, end: ne, unit, back: true, around: null, shift: { start: ns, end: ne, sig: sigOf({ start: ns, end: ne }), for: null } });
    }
  }
  return out;
}

const LABEL: Record<Unit, string> = { gym: "Gym", study: "Study", "drive-in": "Your drive", "drive-home": "Your drive home" };

/** Move that day's routine around its meetings. Returns how many blocks moved. */
export async function fitAround(day: string): Promise<number> {
  const blocks = (await db.blocks.where("day").equals(day).toArray()) as (Block & { shift?: Fit | null })[];
  const started = new Set<string>();
  for (const b of blocks) if (unitOf(b)) {
    const steps = await db.steps.where("block_id").equals(b.id).toArray();
    if (steps.some((s) => s.done_at && !s.deleted_at)) started.add(b.id);
  }
  const t = today();
  const changes = planFit(blocks.map((b) => ({ ...b, started: started.has(b.id) })), day === t ? minutes(nowHHMM()) : day < t ? 24 * 60 : null);
  if (!changes.length) return 0;
  const at = nowISO();
  await db.transaction("rw", db.blocks, async () => {
    for (const c of changes) await db.blocks.update(c.id, { start: c.start, end: c.end, shift: c.shift, updated_at: at } as Partial<Block>);
  });
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    const firsts = new Map<Unit, FitChange>();
    for (const c of changes) { const f = firsts.get(c.unit); if (!f || c.start < f.start) firsts.set(c.unit, c); }
    const words = [...firsts.values()].map((c) => c.back ? `${LABEL[c.unit]} is back at ${shortTime(c.start)}` : `${LABEL[c.unit]} moved to ${shortTime(c.start)}${c.around ? `, around ${c.around}` : ""}`);
    toast((day === t ? "" : "Tomorrow: ") + words.join(" · "));
  }
  return changes.length;
}
