/* One-time tidy-ups that run a few seconds after Perch opens. */
import { db } from "./db";
import * as H from "../head/store";
import { CLOUD, supabase } from "./supabase";
import { toast } from "./toast";
import { dayPrefs } from "./autofill";
import { setSetting } from "./settings";
import { weekKeyOf } from "./week";
import { addDays, today } from "./time";

const DONE = "nest:claude-groceries-cleared";
const norm = (s: string) => s.toLowerCase().split(" · ")[0].replace(/\s+/g, " ").trim();
/** Once (Dec 9, his OK): the grocery items Claude's evening run added go to Head's trash (Undo, or restore from
    Trash). Matched against Claude's own grocery suggestions, so his own items stay. Tries again on the next open
    if it can't see Claude's suggestions yet (offline, not signed in). */
export async function clearClaudeGroceries(): Promise<number> {
  try { if (localStorage.getItem(DONE)) return 0; } catch { return 0; }
  const names = new Set<string>();
  const add = (payload: unknown) => {
    const items = (payload as { items?: { name?: unknown }[] } | null)?.items;
    if (Array.isArray(items)) for (const it of items) if (typeof it?.name === "string" && it.name.trim()) names.add(norm(it.name));
  };
  for (const p of await db.proposals.toArray()) if (p.kind === "grocery") add(p.payload);
  if (CLOUD) {
    if (!navigator.onLine) return 0;
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return 0;
    const { data, error } = await supabase.from("proposals").select("payload").eq("kind", "grocery").limit(500);
    if (error) return 0;
    for (const r of data ?? []) add((r as { payload: unknown }).payload);
  }
  const area = (await db.areas.toArray()).find((a) => a.listMode === "groceries");
  const mine = area ? (await db.tasks.where("areaId").equals(area.id).toArray()).filter((t) => t.status === "open" && t.grocery && names.has(norm(t.title))) : [];
  const undos: (() => Promise<void> | void)[] = [];
  for (const t of mine) undos.push(await H.deleteTask(t.id));
  try { localStorage.setItem(DONE, new Date().toISOString()); } catch { /* storage blocked */ }
  if (mine.length) toast(`${mine.length} grocery items Claude added are in Trash`, async () => { for (const u of undos) await u(); });
  return mine.length;
}

/* Dec 10, "only what's real" (his pick): workouts off, and today's and tomorrow's Morning, Study and Wind down
   lose the steps he never ticks (new days come without them). Once; Settings and Talk can bring them back. */
const LIGHT = "nest:lighter-v1";
export const QUIET = new Set(["morning", "study", "shutdown", "wind"]);
export async function lightenOnce(): Promise<number> {
  try { if (localStorage.getItem(LIGHT)) return 0; } catch { return 0; }
  // A phone with no days behind it (a new install) just starts with the defaults.
  if (!(await db.blocks.where("day").below(today()).count())) { try { localStorage.setItem(LIGHT, "new"); } catch { /* storage blocked */ } return 0; }
  const p = await dayPrefs();
  if (p.workout) await setSetting("day", { ...p, workout: false });
  const t = new Date().toISOString();
  let n = 0;
  for (const day of [today(), addDays(today(), 1)]) {
    for (const b of await db.blocks.where("day").equals(day).toArray()) {
      if (b.deleted_at || b.status !== "open") continue;
      const steps = (await db.steps.where("block_id").equals(b.id).toArray()).filter((x) => !x.deleted_at);
      const started = steps.some((x) => x.done_at);
      const key = weekKeyOf(b);
      if (!started && (b.source_type === "workout" || key === "gym")) { await db.blocks.update(b.id, { deleted_at: t, updated_at: t }); n++; continue; }
      if (!started && key && QUIET.has(key) && steps.length) {
        for (const x of steps) await db.steps.update(x.id, { deleted_at: t, updated_at: t });
        n++;
      }
    }
  }
  try { localStorage.setItem(LIGHT, t); } catch { /* storage blocked */ }
  return n;
}
