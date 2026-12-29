/* Perch's side of the Body frame. The old Fitness code asks for a "db" and "downloads";
   these answer with Perch's own database (the `fit` table) and the iPhone share sheet. */
import { db, nowISO, type FitDoc } from "../lib/db";
import { saveBlob } from "../lib/backup";
import * as H from "../head/store";
import { createStore } from "../head/useHead";
import { groceryOn } from "../lib/focus";
import { both } from "../lib/twoway";

export const LS_PREFIX = "birdfit:v1:";
const DOC_KEYS = ["settings", "program", "body", "meals", "notes"];

/* ---------- storage, shaped like the old artifact database ---------- */

const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export async function fitPut(path: string, value: Record<string, unknown>): Promise<void> {
  let v = plain(value);
  // His other device's change came in while this one was saving: keep both (month logs, day by day), then show Body the result.
  const other = landed.get(path);
  if (other) {
    landed.delete(path);
    if (path.startsWith("logs/")) { v = { ...both(other, v, 2), _u: Math.max(Date.now(), Number(v._u) || 0) }; window.setTimeout(() => tellFrame([{ key: path, value: v }]), 50); }
  }
  await db.fit.put({ key: path, value: v, _u: Number(v._u) || 0, updated_at: nowISO() });
}

interface FitSnap { docChanges(): { type: "modified"; doc: { id: string; data(): Record<string, unknown>; metadata: object } }[] }
const snaps = new Map<string, Set<(snap: FitSnap) => void>>();
const landed = new Map<string, Record<string, unknown>>();
function tellFrame(rows: { key: string; value: Record<string, unknown> }[]) {
  for (const [name, subs] of snaps) {
    const mine = rows.filter((r) => r.key.startsWith(name + "/"));
    if (!mine.length) continue;
    const changes = mine.map((r) => ({ type: "modified" as const, doc: { id: r.key.slice(name.length + 1), data: () => plain(r.value), metadata: {} } }));
    for (const cb of subs) { try { cb({ docChanges: () => changes }); } catch { subs.delete(cb); } } // a frame that's gone
  }
}
/** Changes from his other device, already in the database: hand them to Body. One it's in the middle of saving is kept and joined. */
export function landFit(rows: { key: string; value: Record<string, unknown> }[]): void {
  if (!frameWin || !fitState.get().ready) return; // Body reads the database when it starts
  tellFrame(rows);
  const now = (fitApi()?.exportAll() ?? {}) as { docs?: Record<string, { _u?: number }>; logs?: Record<string, { _u?: number }> };
  for (const r of rows) {
    const id = r.key.split("/")[1], has = (r.key.startsWith("logs/") ? now.logs?.[id] : now.docs?.[id])?._u ?? 0;
    if (has < (Number(r.value._u) || 0)) landed.set(r.key, plain(r.value));
  }
  changedNow();
}

export const fitDb = {
  collection(name: string) {
    return {
      async get() {
        const rows = await db.fit.where("key").startsWith(name + "/").toArray();
        return { docs: rows.map((r) => ({ id: r.key.slice(name.length + 1), data: () => plain(r.value) })) };
      },
      // Body listens here for changes from his other device (two-way sync, Dec 26).
      onSnapshot(cb: (snap: FitSnap) => void) { const s = snaps.get(name) ?? new Set(); s.add(cb); snaps.set(name, s); return () => { s.delete(cb); }; },
    };
  },
  doc(path: string) {
    return {
      set: (value: Record<string, unknown>) => fitPut(path, value),
      delete: async () => { await db.fit.delete(path); },
    };
  },
};

const downloads = {
  async save({ filename, data }: { filename: string; data: string | Blob }) {
    const blob = typeof data === "string" ? new Blob([data], { type: filename.endsWith(".json") ? "application/json" : "text/plain" }) : data;
    saveBlob(blob, filename);
  },
};

/* ---------- live state the rest of Perch can watch ---------- */

export interface FitStep { label: string; value: string; done: boolean }
export interface FitPlanBlock { key: string; icon: string; title: string; start: number | null; minutes: number; steps: FitStep[]; wid?: string; done?: boolean }
export interface FitPlan { date: string; workout: string | null; blocks: FitPlanBlock[] }
export interface FitTimer { on: boolean; end: number; label: string; doneAt: number }
export interface FitApi {
  plan(date?: string): FitPlan;
  tab(): string;
  goTab(t: string): void;
  openWorkout(date: string, wid: string): void;
  openStretch(date: string, k: string): void;
  openToday(date?: string): void;
  checkIn(): void;
  makeup(missed: string): string;
  setWorkout(date: string, wid: string | null): string;
  restoreOverrides(prev: string): void;
  missed(): { date: string; workout: string } | null;
  refresh(): void;
  markWarm(date: string): void;
  timerAdd(s: number): void;
  timerStop(): void;
  exportAll(): unknown;
}

export const fitState = createStore({ ready: false, ver: 0, tab: "workout", depth: 1, timer: null as FitTimer | null, error: "" });
type FitStateT = ReturnType<typeof fitState.get>;
const patch = (p: Partial<FitStateT>) => fitState.set((s) => ({ ...s, ...p }));
let frameWin: (Window & { __fit?: FitApi }) | null = null;
export const fitApi = (): FitApi | null => frameWin?.__fit ?? null;
/** The Fitness page itself (same site), for checking it really drew something. */
export const fitDoc = (): Document | null => { try { return frameWin?.document ?? null; } catch { return null; } };
/** Plain facts about the Body frame, for a Testing report. */
export function fitFrameFacts(): Record<string, unknown> {
  const f = document.querySelector("iframe.bodyframe") as HTMLIFrameElement | null;
  const r = f?.getBoundingClientRect();
  const doc = fitDoc();
  return {
    frame: f ? { shown: getComputedStyle(f).display !== "none", rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null } : "none",
    loaded: doc?.readyState ?? null, view: doc?.querySelector("#view")?.childElementCount ?? null,
    api: !!fitApi(), ready: fitState.get().ready, error: fitState.get().error || null,
    starting: (() => { try { return localStorage.getItem("nest:body-loading"); } catch { return "?"; } })(),
  };
}
export function setFrame(w: Window | null) { frameWin = w as typeof frameWin; if (!w) patch({ ready: false }); }

let changedT = 0;
const listeners = new Set<() => void>();
function changedNow() {
  window.clearTimeout(changedT);
  changedT = window.setTimeout(() => { patch({ ver: fitState.get().ver + 1 }); listeners.forEach((f) => f()); }, 400);
}
/** Called (debounced) after any Fitness save, so the River can catch up. */
export function onFitChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/* ---------- groceries: one list, in Head ---------- */

const norm = (s: string) => s.toLowerCase().split(" · ")[0].replace(/\s+/g, " ").trim();

/** Adds Fitness grocery items to Head's grocery list, skipping ones already there. null = no grocery list in Head. */
export async function addGroceries(items: { name: string; amt?: string }[]): Promise<number | null> {
  const area = (await db.areas.toArray()).find((a) => a.listMode === "groceries" && !a.archived);
  if (!area) return null;
  const have = new Set((await db.tasks.where("areaId").equals(area.id).toArray()).filter((t) => t.status === "open").map((t) => norm(t.title)));
  let n = 0;
  for (const it of items) {
    if (have.has(norm(it.name))) continue;
    await H.addGrocery(it.amt ? `${it.name} · ${it.amt}` : it.name, area.id);
    have.add(norm(it.name));
    n++;
  }
  return n;
}

/* ---------- import a Bird Fitness backup ---------- */

export interface FitnessBackup { app: "bird-fitness"; v?: number; docs: Record<string, Record<string, unknown>>; logs?: Record<string, Record<string, unknown>> }

export function readFitnessBackup(x: unknown): FitnessBackup {
  const b = x as FitnessBackup;
  if (!b || b.app !== "bird-fitness" || !b.docs || typeof b.docs !== "object") throw new Error("That file isn't a Bird Fitness backup.");
  return b;
}

/** Replaces all Body data with the backup (the old app's import did the same). Returns counts. */
export async function importFitness(b: FitnessBackup): Promise<{ sessions: number; months: number }> {
  const now = Date.now();
  let sessions = 0;
  await db.transaction("rw", db.fit, async () => {
    await db.fit.clear();
    for (const k of DOC_KEYS) if (b.docs[k]) await fitPut("fit/" + k, { ...b.docs[k], _u: now });
    for (const [mk, m] of Object.entries(b.logs || {})) {
      sessions += Object.keys((m as { sessions?: object }).sessions || {}).length;
      await fitPut("logs/" + mk, { ...m, _u: now });
    }
  });
  await resetFitCache();
  return { sessions, months: Object.keys(b.logs || {}).length };
}

export async function fitCounts(): Promise<{ docs: number; months: number }> {
  const rows: FitDoc[] = await db.fit.toArray();
  return { docs: rows.filter((r) => r.key.startsWith("fit/")).length, months: rows.filter((r) => r.key.startsWith("logs/")).length };
}

/** The Fitness screens keep a quick copy in localStorage. After a restore or import, drop it and reload. */
export async function resetFitCache(): Promise<void> {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith(LS_PREFIX)) localStorage.removeItem(k); }
  } catch { /* storage blocked */ }
  try { frameWin?.location.reload(); } catch { /* no frame yet */ }
}

/* ---------- the object the frame finds on window.parent ---------- */

export function installFitHost() {
  (window as unknown as { __nestFit: unknown }).__nestFit = {
    db: fitDb,
    downloads,
    addGroceries,
    groceryOn, // groceries wait (Dec 9): Body doesn't offer "Send to Head" until he turns them on
    ready: () => { try { localStorage.removeItem("nest:body-loading"); } catch { /* storage blocked */ } patch({ ready: true, error: "", ver: fitState.get().ver + 1 }); },
    error: (msg: string) => {
      (window as unknown as { __nestNoteError?: (m: string) => void }).__nestNoteError?.("Body: " + msg);
      if (!fitState.get().ready) patch({ error: String(msg).slice(0, 200) });
    },
    changed: changedNow,
    tab: (tab: string, depth: number) => { const s = fitState.get(); if (s.tab !== tab || s.depth !== depth) patch({ tab, depth }); },
    timer: (t: FitTimer) => patch({ timer: t.on || t.doneAt ? { ...t } : null }),
  };
}
