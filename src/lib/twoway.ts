/* Two-way sync (Dec 26): his phone and his Mac hold the same day. Until now changes only went up, so a Mac left alone for
   a week could show old things and send them over newer ones.
   How it decides, row by row:
   - The newer edit wins (each row carries its own stamp). A row he changed here and hasn't sent yet is an edit like any other.
   - Rings (settings "days") and Body's month logs are many things in one row: both sides are kept, the newer one per day.
   - Each device lays out the usual week by itself, so the same Work block can exist twice. The one he touched stays, else
     the older one; the other goes away everywhere.
   - Only when a second device is really in use. With one phone, nothing here runs.
   Pure enough to test with two pretend devices (tests/twoway.test.ts). */
import type { NestDB, Block } from "./db";

export interface CloudRow { tbl: string; id: string; data: Record<string, unknown> | null; updated_at: string; deleted_at: string | null }
/** What this device changed and hasn't sent. goneAt: when a row waiting to be sent was deleted here. */
export interface Pending { has(tbl: string, id: string): boolean; goneAt(tbl: string, id: string): number; add(tbl: string, id: string): void; drop(tbl: string, id: string): void }
export interface Applied { put: number; removed: number; kept: number; merged: number; doubles: number; fit: { key: string; value: Record<string, unknown> }[] }

/** Tables that come back down. Reports have their own way (Claude's "fixed" notes). */
export const DOWN = new Set(["days", "blocks", "steps", "settings", "areas", "projects", "tasks", "templates", "trash", "fit", "budget", "photos"]);
/** This device's own business. */
const OWN_SETTINGS = new Set(["last_backup", "testing", "details"]);

const ms = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : typeof x === "string" ? Date.parse(x) || 0 : 0);
/** When a row was last changed, by its own stamp. */
export function stampOf(tbl: string, d: Record<string, unknown> | null | undefined): number {
  if (!d) return 0;
  if (tbl === "fit") return ms((d.value as Record<string, unknown> | undefined)?._u) || ms(d._u);
  if (tbl === "trash") return ms(d.deletedAt);
  if (tbl === "photos") return ms(d.at); // a photo never changes
  return Math.max(ms(d._u), ms(d.updated_at), ms(d.updatedAt));
}
const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, v]) => v !== undefined && !(typeof Blob !== "undefined" && v instanceof Blob)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);
export const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);
/** Both sides, key by key; where both have it, the newer side's. `deep`: how many levels are lists of separate things. */
export function both(older: Obj, newer: Obj, deep: number): Obj {
  const out: Obj = { ...older };
  for (const [k, v] of Object.entries(newer)) out[k] = deep > 1 && isObj(v) && isObj(older[k]) ? both(older[k] as Obj, v, deep - 1) : v;
  return out;
}
/** Rows that hold many things: joined, not replaced. Null when this row isn't one. */
export function join(tbl: string, id: string, a: Obj, b: Obj): Obj | null {
  const [older, newer] = stampOf(tbl, a) <= stampOf(tbl, b) ? [a, b] : [b, a];
  if (tbl === "settings" && id === "days" && isObj(older.value) && isObj(newer.value)) return { ...newer, value: both(older.value, newer.value, 2) };
  if (tbl === "settings" && id === "prayers" && isObj(older.value) && isObj(newer.value) && Array.isArray(older.value.items) && Array.isArray(newer.value.items)) {
    const has = new Set((newer.value.items as Obj[]).map((x) => x.id));
    return { ...newer, value: { ...newer.value, items: [...newer.value.items, ...(older.value.items as Obj[]).filter((x) => !has.has(x.id))] } };
  }
  if (tbl === "fit" && id.startsWith("logs/") && isObj(older.value) && isObj(newer.value)) return { ...newer, value: both(older.value, newer.value, 2) };
  return null;
}

/* ---------- the same block laid out by two devices ---------- */
const AUTO = new Set(["week", "workout", "calendar", "drive", "bill"]);
/** 2: he did something with it. 1: it moved (he or Perch did that). 0: just as it was laid out. */
const care = (b: Block) => (b.status !== "open" || b.deleted_at ? 2 : b.updated_at !== b.created_at ? 1 : 0);
/** Which of two rows for the same thing goes away, or null when both belong. Both devices reach the same answer. */
export function double(a: Block, b: Block): Block | null {
  if (a.id === b.id || a.day !== b.day || !a.source_id || a.source_type !== b.source_type || a.source_id !== b.source_id) return null;
  const from = (x: Block) => x.by ?? "";
  if (from(a) && from(a) === from(b)) return null;                                    // he put it there twice himself
  if (!AUTO.has(a.source_type ?? "") && !(a.source_type === "task" && from(a) && from(b))) return null;
  if (a.deleted_at && b.deleted_at) return null;
  if (a.deleted_at || b.deleted_at) {
    const [gone, live] = a.deleted_at ? [a, b] : [b, a];
    return care(live) < 2 && live.created_at < gone.deleted_at! ? live : null;         // taken off on one, still open on the other
  }
  if (care(a) !== care(b)) return care(a) > care(b) ? b : a;
  return a.created_at < b.created_at || (a.created_at === b.created_at && a.id < b.id) ? b : a;
}

/** Bring other devices' rows in. `quiet` runs a write that isn't an edit (so it doesn't go straight back up). */
export async function applyRows(db: NestDB, rows: CloudRow[], p: Pending, quiet: (tables: string[], f: () => Promise<void>) => Promise<void>, first = false): Promise<Applied> {
  const out: Applied = { put: 0, removed: 0, kept: 0, merged: 0, doubles: 0, fit: [] };
  const by = new Map<string, CloudRow[]>();
  for (const r of rows) if (DOWN.has(r.tbl) && !(r.tbl === "settings" && OWN_SETTINGS.has(r.id))) { if (!by.has(r.tbl)) by.set(r.tbl, []); by.get(r.tbl)!.push(r); }
  const killed = new Set<string>();
  for (const [tbl, list] of by) {
    const table = db.table(tbl);
    if (tbl === "blocks") list.sort((a, b) => Number(!!b.deleted_at || !b.data) - Number(!!a.deleted_at || !a.data)); // what was taken off first
    await quiet(tbl === "blocks" ? ["blocks", "steps"] : [tbl], async () => {
      const here = (await table.bulkGet(list.map((r) => r.id))) as (Obj | undefined)[];
      for (let i = 0; i < list.length; i++) {
        const r = list[i], mine = here[i], theirs = r.data && Object.keys(r.data).length ? r.data : null;
        if (tbl === "steps" && theirs && killed.has(String(theirs.block_id))) { if (!mine) p.add(tbl, r.id); continue; } // its block just went away: so does this, everywhere
        if (!theirs) { // taken off for good somewhere else
          if (!mine) { p.drop(tbl, r.id); continue; }
          if (stampOf(tbl, mine) > (ms(r.deleted_at) || ms(r.updated_at))) { p.add(tbl, r.id); out.kept++; continue; } // he changed it here after that
          await table.delete(r.id); p.drop(tbl, r.id); out.removed++;
          if (tbl === "blocks") for (const s of await db.steps.where("block_id").equals(r.id).toArray()) { await db.steps.delete(s.id); p.add("steps", s.id); }
          continue;
        }
        if (!mine) {
          // Deleted here and not sent yet: that stands, unless it was changed over there after.
          if (p.has(tbl, r.id)) { if (!(p.goneAt(tbl, r.id) < stampOf(tbl, theirs)) || killed.has(r.id)) { out.kept++; continue; } p.drop(tbl, r.id); }
          if (tbl === "blocks" && (await settleDouble(db, theirs as unknown as Block, p, killed, out))) continue;
          await table.put(theirs); out.put++;
          if (tbl === "fit") out.fit.push({ key: r.id, value: theirs.value as Obj });
          continue;
        }
        if (same(mine, theirs)) { p.drop(tbl, r.id); continue; }
        const a = stampOf(tbl, mine), b = stampOf(tbl, theirs);
        const joined = p.has(tbl, r.id) || first ? join(tbl, r.id, mine, theirs) : null; // changed on both sides since they last met
        if (joined && !same(joined, a > b ? mine : theirs)) {
          const t = Math.max(Date.now(), a + 1, b + 1);
          const v = tbl === "fit" ? { ...joined, value: { ...(joined.value as Obj), _u: t }, _u: t, updated_at: new Date(t).toISOString() } : { ...joined, updated_at: new Date(t).toISOString() };
          await table.put(v); p.add(tbl, r.id); out.merged++;
          if (tbl === "fit") out.fit.push({ key: r.id, value: (v as Obj).value as Obj });
          continue;
        }
        if (b > a || (b === a && !p.has(tbl, r.id) && tbl !== "fit")) {
          await table.put(theirs); p.drop(tbl, r.id); out.put++;
          if (tbl === "fit") out.fit.push({ key: r.id, value: theirs.value as Obj });
        } else { if (a > b) p.add(tbl, r.id); out.kept++; }
      }
    });
  }
  return out;
}

/** A block from another device that this one also laid out: true when the other device's copy is the one to go. */
async function settleDouble(db: NestDB, theirs: Block, p: Pending, killed: Set<string>, out: Applied): Promise<boolean> {
  if (!theirs.source_id) return false;
  const local = (await db.blocks.where("day").equals(theirs.day).toArray()).filter((b) => b.source_id === theirs.source_id);
  for (const mine of local) {
    const loser = double(mine, theirs);
    if (!loser) continue;
    out.doubles++;
    killed.add(loser.id);
    p.add("blocks", loser.id);
    if (loser.id === theirs.id) return true; // never lands here, and goes away there
    await db.blocks.delete(mine.id);
    for (const s of await db.steps.where("block_id").equals(mine.id).toArray()) { await db.steps.delete(s.id); p.add("steps", s.id); }
  }
  return false;
}
