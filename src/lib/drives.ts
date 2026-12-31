/* Dec 10: a meeting somewhere else gets its drive on the River, right before it: "Drive · Youth Pastor Lunch"
   11:40–12:00, from Claude's drive estimate (where he'll be just before → the meeting's place) plus 5 minutes.
   The drive follows the meeting when it moves and comes off when it's canceled or he says No, unless he changed
   the drive block himself. The lock-screen "Leave by" buzz comes from Supabase (0007). */
import { db, type Block } from "./db";
import { addBlock } from "./river";
import { startMin } from "./coach";
import { GONE } from "./calendar-accept";
import { nameCut } from "./text";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const sigOf = (b: { start: string; end: string | null }) => `${b.start}|${b.end ?? ""}`;
const live = (b: Block) => !b.deleted_at && b.status !== "skipped";

/** Where the drive should sit for a meeting block, or null (no drive, or it would start before 4 AM). */
export function driveFor(meet: Pick<Block, "start" | "end">, drive: number | null | undefined): { start: string; end: string } | null {
  if (!drive || drive <= 0) return null;
  const s = startMin(meet as Block);
  const from = s - Math.min(drive, 240) - 5;
  return from >= 4 * 60 ? { start: hhmm(from), end: meet.start } : null;
}

/** Put, move or take off that day's drives. Returns how many changed. */
export async function placeDrives(day: string): Promise<number> {
  const events = new Map((await db.calendar.where("day").equals(day).toArray()).map((e) => [e.id, e]));
  const blocks = await db.blocks.where("day").equals(day).toArray();
  const meets = new Map(blocks.filter((b) => live(b) && b.source_type === "calendar" && b.source_id).map((b) => [b.source_id!, b]));
  const drives = blocks.filter((b) => b.source_type === "drive" && b.source_id);
  const t = new Date().toISOString();
  let n = 0;
  for (const [sid, m] of meets) {
    const want = driveFor(m, events.get(sid)?.drive);
    const d = drives.find((x) => x.source_id === sid);
    if (!want) continue;
    if (!d) {
      const { id } = await addBlock({ day, start: want.start, end: want.end, kind: "life", icon: "drive", title: nameCut(`Drive · ${m.title}`), steps: [], source_type: "drive", source_id: sid });
      await db.blocks.update(id, { cal_sig: sigOf(want) });
      n++;
    } else if (d.deleted_at) {
      if (d.cal_sig === GONE) { await db.blocks.update(d.id, { deleted_at: null, start: want.start, end: want.end, cal_sig: sigOf(want), updated_at: t }); n++; } // Perch took it off; it's back
    } else if (d.status === "open" && d.cal_sig === sigOf(d) && (sigOf(d) !== sigOf(want) || d.title !== nameCut(`Drive · ${m.title}`))) { // moved, or called something else now
      await db.blocks.update(d.id, { start: want.start, end: want.end, title: nameCut(`Drive · ${m.title}`), cal_sig: sigOf(want), updated_at: t }); n++;
    }
  }
  // No meeting (canceled, he said No) or no drive any more: off, if he hadn't changed it.
  for (const d of drives) {
    if (d.deleted_at || d.status !== "open" || d.cal_sig !== sigOf(d)) continue;
    const m = meets.get(d.source_id!);
    if (m && driveFor(m, events.get(d.source_id!)?.drive)) continue;
    await db.blocks.update(d.id, { deleted_at: t, updated_at: t, cal_sig: GONE }); n++;
  }
  return n;
}
