/* A copy of everything on this device, kept on this device, from just before something big (the first time two devices
   are matched). Its own small database, so nothing that happens to the real one can touch it. The last three are kept. */
import Dexie from "dexie";
import { exportAll, type Backup } from "./backup";
import { db } from "./db";

interface Copy { at: string; why: string; data: Backup }
const box = () => { const d = new Dexie("bird-nest-safety"); d.version(1).stores({ copies: "at" }); return d; };

export async function keepSafetyCopy(why: string): Promise<void> {
  if (!(await db.tasks.count())) return; // a new device: nothing of his here yet
  const d = box();
  try {
    const t = d.table<Copy, string>("copies");
    await t.put({ at: new Date().toISOString(), why, data: await exportAll() });
    const keys = await t.orderBy("at").primaryKeys();
    if (keys.length > 3) await t.bulkDelete(keys.slice(0, -3));
  } catch { /* no room: the cloud copy is still there */ } finally { d.close(); }
}
export async function safetyCopies(): Promise<{ at: string; why: string }[]> {
  if (!(await Dexie.exists("bird-nest-safety"))) return [];
  const d = box();
  try { return (await d.table<Copy, string>("copies").orderBy("at").reverse().toArray()).map(({ at, why }) => ({ at, why })); } finally { d.close(); }
}
export async function safetyCopy(at: string): Promise<Backup | null> {
  const d = box();
  try { return (await d.table<Copy, string>("copies").get(at))?.data ?? null; } finally { d.close(); }
}
