/* Phase 4 sync. The phone is the main copy; the cloud keeps a copy so Claude can read it
   (and so a new phone can restore). Every local write marks its row "dirty"; a dirty row is
   pushed to Supabase `nest_rows` when signed in and online. Claude's writes (proposals,
   calendar, mail) live in their own tables and are pulled down. Nothing here ever blocks the app. */
import { isHold } from "./headsup"; // Perch's own busy holds on Google are not meetings
import type { Session } from "@supabase/supabase-js";
import { db, nowISO } from "./db";
import { CLOUD, supabase } from "./supabase";
import { createStore } from "../head/useHead";
import { today, addDays } from "./time";
import { cleanDeep, evTitle } from "./text";
import { flushAnswers, laySaid } from "./answers";
import { deviceId, deviceName } from "./device";
import { applyRows, DOWN, type CloudRow } from "./twoway";

/** Phone tables copied to the cloud. Photos too since Dec 26 (each is shrunk to under 240 KB); proposals/calendar/mail come down, not up. */
export const SYNC_TABLES = ["days", "blocks", "steps", "settings", "areas", "projects", "tasks", "templates", "trash", "fit", "reports", "budget", "photos"] as const;
type SyncTable = (typeof SYNC_TABLES)[number];

const DIRTY = "nest:dirty";
const SEP = "\u0001";

const LAST = "nest:last-sync";
const lastSaved = () => { try { return localStorage.getItem(LAST) || ""; } catch { return ""; } };
export const cloud = createStore({
  signedIn: false, email: "", pending: 0, lastSync: lastSaved(), error: "" as string, busy: false, claimed: false,
  checked: false, // the first try since the app opened is over (so Today doesn't flash "not syncing" while it starts)
});
const patch = (p: Partial<ReturnType<typeof cloud.get>>) => cloud.set((s) => ({ ...s, ...p }));

/* ---------- dirty rows (kept in localStorage so a closed app still pushes later) ---------- */

let dirty: Map<string, number> = load();
/** When each row waiting to go up was deleted (so a later change on his other device can bring it back). */
const GONE = "nest:dirty-gone";
const gone = new Map<string, number>((() => { try { return Object.entries(JSON.parse(localStorage.getItem(GONE) || "{}") as Record<string, number>); } catch { return []; } })());
let ver = 0;
/* Writes that come FROM the cloud (a restore) aren't edits, so they aren't marked. Only that transaction is quiet:
   anything Anthony changes at the same moment still syncs. */
const QUIET = "__nestQuiet";
const isQuiet = (tx: unknown) => !!(tx && (tx as Record<string, unknown>)[QUIET]);

function load(): Map<string, number> {
  try { const a = JSON.parse(localStorage.getItem(DIRTY) || "[]") as string[]; return new Map(a.map((k) => [k, 0])); } catch { return new Map(); }
}
let saveT = 0;
function save() {
  window.clearTimeout(saveT);
  saveT = window.setTimeout(() => {
    for (const k of gone.keys()) if (!dirty.has(k)) gone.delete(k);
    try { localStorage.setItem(DIRTY, JSON.stringify([...dirty.keys()])); localStorage.setItem(GONE, JSON.stringify(Object.fromEntries(gone))); } catch { /* full or blocked */ }
  }, 50);
  patch({ pending: dirty.size });
}
export function markDirty(tbl: string, id: unknown) {
  if (id == null) return;
  dirty.set(tbl + SEP + String(id), ++ver);
  save();
  schedule(4000);
}
export const pendingCount = () => dirty.size;

/** Everything on the phone, marked to go up (first sign-in, or after a restore from a file). */
export async function markAll(except?: Set<string>): Promise<number> {
  for (const t of SYNC_TABLES) {
    const keys = await db.table(t).toCollection().primaryKeys();
    for (const k of keys) if (!except?.has(t + SEP + String(k))) dirty.set(t + SEP + String(k), ++ver);
  }
  save();
  return dirty.size;
}

/* ---------- hooks: every write to a synced table marks its row ---------- */

/** Each table's own "last changed" field. (Body keeps its own inside the document.) */
const STAMP: Partial<Record<SyncTable, "_u" | "updated_at">> = { days: "updated_at", blocks: "updated_at", steps: "updated_at", settings: "updated_at", budget: "updated_at", areas: "_u", projects: "_u", tasks: "_u", templates: "_u" };
function freshen(o: Record<string, unknown>, f: "_u" | "updated_at") {
  const at = f === "_u" ? Number(o._u) || 0 : Date.parse(String(o.updated_at ?? "")) || 0;
  if (Date.now() - at > 5000) o[f] = f === "_u" ? Date.now() : nowISO();
}

let hooked = false;
export function installSync() {
  if (hooked) return;
  hooked = true;
  for (const t of SYNC_TABLES) {
    const table = db.table(t);
    const kp = table.schema.primKey.keyPath as string;
    const own = STAMP[t];
    table.hook("creating", function (pk, obj, tx) {
      if (isQuiet(tx)) return;
      const o = obj as Record<string, unknown>;
      if (t === "fit" && Date.now() - (Date.parse(String(o.updated_at ?? "")) || 0) > 5000 && o.value) { o.value = { ...(o.value as object), _u: Date.now() }; o._u = Date.now(); }
      if (own) freshen(o, own); // brought back from the trash or a backup file: that's an edit made now
      markDirty(t, pk ?? o[kp]);
    });
    table.hook("updating", function (mods, pk, _obj, tx) {
      if (isQuiet(tx) || !Object.keys(mods as object).length) return; // saved again just as it was: not an edit
      markDirty(t, pk);
      if (own && !(own in (mods as Record<string, unknown>))) return { [own]: own === "_u" ? Date.now() : nowISO() }; // every edit carries its time
    });
    table.hook("deleting", function (pk, _obj, tx) { if (!isQuiet(tx)) { gone.set(t + SEP + String(pk), Date.now()); markDirty(t, pk); } });
  }
  if (!CLOUD) return;
  // Once: the photos taken before they went up at all.
  try { if (!localStorage.getItem("nest:photos-up")) { localStorage.setItem("nest:photos-up", "1"); void db.photos.toCollection().primaryKeys().then((ks) => ks.forEach((k) => markDirty("photos", k))).catch(() => undefined); } } catch { /* storage blocked */ }
  supabase.auth.onAuthStateChange((_e, s) => void onSession(s));
  void supabase.auth.getSession().then(({ data }) => onSession(data.session));
  window.addEventListener("online", () => schedule(500));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(800); });
  window.setInterval(() => { if (!document.hidden) schedule(0); }, 120_000);
  window.setInterval(() => { if (!document.hidden && twoWay()) void pullLight(); }, 30_000);
}

let session: Session | null = null;
async function onSession(s: Session | null) {
  const was = session?.user.id;
  session = s;
  patch({ signedIn: !!s, email: s?.user.email ?? "" });
  if (!s) { patch({ checked: true }); return; }
  if (was !== s.user.id) {
    // Tie Claude's token to this account. (Joining the cloud copy happens in syncNow, before anything is pushed.)
    try { const { data } = await supabase.rpc("nest_claim_gateway"); patch({ claimed: !!data }); } catch { /* offline */ }
  }
  schedule(300);
}

/* ---------- push + pull ---------- */

let timer = 0;
export function schedule(ms: number) {
  if (!CLOUD) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), ms);
}

let running = false;
export async function syncNow(): Promise<boolean> {
  if (!CLOUD || running || !navigator.onLine || !session) { if (CLOUD && !running) patch({ checked: true }); return false; }
  running = true;
  patch({ busy: true });
  const errs: string[] = [];
  const msg = (e: unknown) => (e as Error)?.message || String(e);
  try {
    // Up: his changes. If this fails, the pull below still runs (Dec 2: one stuck push held back every
    // calendar and Claude update, and nothing said so).
    try {
      await ensureJoined(session.user.id);
      // His other device first, so nothing old goes over something new. If that keeps failing, his changes still go up.
      try { if (await othersHere(session.user.id)) await pullOthers(); pullFails = 0; }
      catch (e) { if (++pullFails < 3) throw e; errs.push(msg(e)); }
      await pullReports(); // before pushing, so Claude's "fixed" notes are never overwritten by an older copy
      await pushDirty(session.user.id);
      await pushDerived(session.user.id);
    } catch (e) { errs.push(msg(e)); }
    // Down: calendar, Claude's tasks, mail, money.
    try { await pullClaude(); } catch (e) { errs.push(msg(e)); }
    if (!errs.length) { const t = nowISO(); try { localStorage.setItem(LAST, t); } catch { /* blocked */ } patch({ lastSync: t }); }
    patch({ error: errs.join(" · ").slice(0, 300) });
    return !errs.length;
  } finally {
    running = false;
    patch({ busy: false, pending: dirty.size, checked: true });
  }
}

/** First sync for this account on this phone (a new phone, or after a reset): bring the cloud copy down,
    THEN send everything up. Body's rows (settings, program, logs) come from the cloud when it has them, so
    the fresh defaults a new phone starts with can't overwrite the real ones. If this fails (offline),
    nothing is pushed and it tries again next sync. */
const joined = new Set<string>();
async function ensureJoined(userId: string) {
  const key = "nest:pushed-all:" + userId;
  if (joined.has(userId)) return;
  let done = false;
  try { done = !!localStorage.getItem(key); } catch { /* blocked */ }
  if (!done) {
    const got = new Set<string>();
    // Body first, straight from the cloud (a new device's fresh defaults look newer than they are). Then everything
    // else by the two-way rules, so a day this device already laid out by itself isn't on the River twice.
    const n = await restoreFromCloud({ cloudWins: ["fit"], tables: ["fit"], got });
    await pullOthers(got);
    if (n) { const { resetFitCache } = await import("../body/host"); await resetFitCache(); }
    await markAll(got); // what just came down is already up there
    try { localStorage.setItem(key, nowISO()); } catch { /* blocked */ }
  }
  joined.add(userId);
}

/* ---------- his other device (Dec 26; the rules are in twoway.ts) ---------- */

const PULL = "nest:pull", SEEN = "nest:pull-seen", OTHERS = "nest:others";
const OVERLAP = 10 * 60_000;
export interface Other { id: string; name: string; day: string }
const readLS = <T,>(k: string, or: T): T => { try { return (JSON.parse(localStorage.getItem(k) || "null") as T) ?? or; } catch { return or; } };
const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } };
/** The other devices used in the last month, as last heard. */
export const others = (): Other[] => readLS<Other[]>(OTHERS, []);
export const twoWay = () => CLOUD && others().length > 0;

/* Rows sent or taken in lately, by their cloud time: the pull looks back ten minutes, and these aren't news. */
let seen: Record<string, number> | null = null;
function noteSeen(k: string, at: string) { seen ??= readLS(SEEN, {}); seen[k] = Date.parse(at); }
function saveSeen() {
  if (!seen) return;
  const from = Math.min(Date.parse(readLS<string>(PULL, "")) || Date.now(), Date.now()) - 2 * OVERLAP;
  for (const k of Object.keys(seen)) if (!(seen[k] >= from)) delete seen[k];
  writeLS(SEEN, seen);
}

let looked = 0;
/** Say this device is in use (once a day), and see which others are. */
async function othersHere(userId: string): Promise<boolean> {
  const me = deviceId(), day = today();
  if (!me) return false;
  if (looked && Date.now() - looked < 10 * 60_000) return twoWay();
  if (readLS<string>("nest:here", "") !== day) {
    const at = nowISO();
    const { error } = await supabase.from("nest_rows").upsert([{ user_id: userId, tbl: "device", id: me, data: { name: deviceName(), day }, day: null, updated_at: at, deleted_at: null }], { onConflict: "user_id,tbl,id" });
    if (error) throw new Error(error.message);
    writeLS("nest:here", day);
  }
  const r = await supabase.from("nest_rows").select("id,data").eq("tbl", "device").is("deleted_at", null).limit(50);
  if (r.error) throw new Error(r.error.message);
  const since = addDays(day, -30);
  writeLS(OTHERS, ((r.data ?? []) as { id: string; data: { name?: string; day?: string } }[]).filter((x) => x.id !== me && (x.data?.day ?? "") >= since)
    .map((x) => ({ id: x.id, name: x.data.name ?? "Another device", day: x.data.day! })).sort((a, b) => b.day.localeCompare(a.day)));
  looked = Date.now();
  return twoWay();
}

const pend = {
  has: (t: string, id: string) => dirty.has(t + SEP + id),
  goneAt: (t: string, id: string) => gone.get(t + SEP + id) ?? Infinity,
  add: (t: string, id: string) => { if (!dirty.has(t + SEP + id)) markDirty(t, id); },
  drop: (t: string, id: string) => { if (dirty.delete(t + SEP + id)) save(); },
};
const quiet = (tables: string[], f: () => Promise<void>) => db.transaction("rw", tables, async (tx) => { (tx as unknown as Record<string, unknown>)[QUIET] = true; await f(); });

let lastPull = 0;
let pullFails = 0;
const waiting = new Set<() => void>();
/** `got`: every row the cloud holds (joining: only what it doesn't have goes up). */
async function pullOthers(got?: Set<string>): Promise<number> {
  const cur = got ? "" : readLS<string>(PULL, ""), first = !cur;
  // The first time another device's changes come in here: a copy of how it was, first.
  if (got || !readLS<boolean>("nest:safety", false)) { await (await import("./safety")).keepSafetyCopy("Before your devices were matched"); if (!got) writeLS("nest:safety", true); }
  const from = cur ? new Date(Date.parse(cur) - OVERLAP).toISOString() : "1970-01-01T00:00:00Z";
  seen ??= readLS(SEEN, {});
  let top = 0, n = 0;
  const fit: { key: string; value: Record<string, unknown> }[] = [];
  const had = new Set<string>();
  // Photos on their own, a few at a time: they're the only big rows.
  for (const [tbls, size] of [[[...DOWN].filter((t) => t !== "photos"), 500], [["photos"], 12]] as [string[], number][]) for (let after = from, skip = 0; ;) {
    const { data, error } = await supabase.from("nest_rows").select("tbl,id,data,updated_at,deleted_at").in("tbl", tbls).gte("updated_at", after)
      .order("updated_at").order("tbl").order("id").range(skip, skip + size - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as CloudRow[];
    if (got) for (const r of page) got.add(r.tbl + SEP + r.id);
    const news = page.filter((r) => { const k = r.tbl + SEP + r.id, at = Date.parse(r.updated_at); if (had.has(k + at) || seen![k] === at) return false; had.add(k + at); return true; });
    if (news.length) {
      const a = await applyRows(db, news, pend, quiet, first);
      n += a.put + a.removed + a.merged + a.doubles; fit.push(...a.fit);
      for (const r of news) noteSeen(r.tbl + SEP + r.id, r.updated_at);
    }
    if (page.length) top = Math.max(top, Date.parse(page[page.length - 1].updated_at));
    if (page.length < size) break;
    // Next page from the last row's time, not by counting: a row that changes meanwhile moves to the end, and counting would skip one.
    const last = page[page.length - 1].updated_at;
    if (Date.parse(last) === Date.parse(after)) skip += size; else { after = last; skip = 0; }
  }
  writeLS(PULL, new Date(Math.min(Math.max(top, Date.parse(cur) || 0) || Date.now(), Date.now())).toISOString()); // never ahead of this device's clock
  saveSeen(); save();
  if (fit.length) { const { landFit } = await import("../body/host"); landFit(fit); }
  lastPull = Date.now();
  waiting.forEach((f) => f()); waiting.clear();
  return n;
}
/** While it's open: a quick look for changes from the other device, between full syncs. */
async function pullLight() {
  if (running || !session || !navigator.onLine) return;
  running = true;
  try { await pullOthers(); if (dirty.size) schedule(1000); } catch { /* the full sync says so */ } finally { running = false; }
}

/** Has this device heard from his others in the last ten minutes? (True when there are none.) */
export const heardFromOthers = () => !twoWay() || Date.now() - lastPull < 10 * 60_000;
/** Before Perch lays out or moves blocks by itself: wait for what the other device did (six seconds at most). */
export function caughtUp(): Promise<void> {
  if (!twoWay() || !navigator.onLine || Date.now() - lastPull < 10 * 60_000 || (cloud.get().checked && !session)) return Promise.resolve();
  if (!running) schedule(0);
  return new Promise((ok) => { const go = () => { window.clearTimeout(t); waiting.delete(go); ok(); }; const t = window.setTimeout(go, 6000); waiting.add(go); });
}

/* Rows the cloud refused even on their own (rare: a value Postgres can't store). They're set aside so the
   rest keep syncing; Settings shows the count. */
const STUCK = "nest:sync-stuck";
function noteStuck(key: string, why: string) {
  try {
    const m = JSON.parse(localStorage.getItem(STUCK) || "{}") as Record<string, string>;
    m[key] = why.slice(0, 160);
    localStorage.setItem(STUCK, JSON.stringify(m));
  } catch { /* blocked */ }
}
export function stuckRows(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(STUCK) || "{}") as Record<string, string>; } catch { return {}; }
}

/** The cloud refused the CONTENT (Postgres "data exception" 22xxx / "constraint" 23xxx), not the connection. */
function isDataError(e: { message: string; code?: string }): boolean {
  return /^2[23]/.test(e.code ?? "") || /unicode|escape sequence|invalid input|malformed|violates|too long|out of range/i.test(e.message);
}

/** Rows as they are on the phone, minus anything that can't go up (photo blobs). */
function clean(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!(v instanceof Blob)) out[k] = v;
  return cleanDeep(out);
}

async function pushDirty(userId: string) {
  if (!dirty.size) return;
  const snap = new Map(dirty);
  const byTable = new Map<string, string[]>();
  for (const k of snap.keys()) { const [t, id] = k.split(SEP); if (!byTable.has(t)) byTable.set(t, []); byTable.get(t)!.push(id); }
  for (const [t, ids] of byTable) {
    if (!(SYNC_TABLES as readonly string[]).includes(t)) { ids.forEach((id) => dirty.delete(t + SEP + id)); continue; }
    const rows = await db.table(t as SyncTable).bulkGet(ids);
    let batch: Record<string, unknown>[] = [];
    let size = 0;
    const done = (r: Record<string, unknown>) => { noteSeen(t + SEP + r.id, r.updated_at as string); const k = t + SEP + r.id; if (dirty.get(k) === snap.get(k)) dirty.delete(k); };
    const send = async () => {
      if (!batch.length) return;
      const { error } = await supabase.from("nest_rows").upsert(batch, { onConflict: "user_id,tbl,id" });
      if (!error) batch.forEach(done);
      else if (!isDataError(error)) throw new Error(error.message); // offline, signed out, server busy: try again later
      else {
        // One bad row shouldn't hold back the rest: send them one at a time and set aside any the cloud refuses.
        for (const r of batch) {
          const one = await supabase.from("nest_rows").upsert([r], { onConflict: "user_id,tbl,id" });
          if (!one.error) done(r);
          else { noteStuck(t + SEP + r.id, one.error.message); dirty.delete(t + SEP + r.id); }
        }
      }
      save();
      batch = []; size = 0;
    };
    for (let i = 0; i < ids.length; i++) {
      const row = rows[i] as Record<string, unknown> | undefined;
      const data = row ? clean(row) : {};
      const item = {
        user_id: userId, tbl: t, id: ids[i], data,
        day: typeof data.day === "string" ? data.day : null,
        updated_at: nowISO(),
        deleted_at: row ? ((data.deleted_at as string | null | undefined) ?? null) : new Date(gone.get(t + SEP + ids[i]) ?? Date.now()).toISOString(),
      };
      batch.push(item);
      size += JSON.stringify(data).length;
      if (batch.length >= 200 || size > 400_000) await send();
    }
    await send();
  }
}

/* What Claude needs that only the phone can work out: the next week of Body plans and a few settings. */
type FitPlanLike = { date: string; workout: string | null; blocks: { key: string; title: string; start: number | null; minutes: number; done?: boolean; steps: { label: string; value: string; done?: boolean }[] }[] };
export type BodyDerived = { days: FitPlanLike[]; missed: { date: string; workout: string } | null };
let derivedProvider: (() => BodyDerived | null) | null = null;
export function setBodyPlanProvider(fn: () => BodyDerived | null) { derivedProvider = fn; }
let lastDerived = "";

async function pushDerived(userId: string) {
  let body: BodyDerived | null = null;
  try { body = derivedProvider?.() ?? null; } catch { body = null; }
  const fitSettings = (await db.fit.get("fit/settings"))?.value as Record<string, unknown> | undefined;
  const head = (await db.settings.get("head"))?.value as Record<string, unknown> | undefined;
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const prefs = {
    tz: "America/Los_Angeles",
    gym_days: fitSettings?.gymDays ?? null,               // 0 = Sunday
    gym_time: typeof fitSettings?.gymTime === "number" ? hm(fitSettings.gymTime as number) : null,
    units: fitSettings?.units ?? "lb",
    plan_time: head?.planTime ?? null, shutdown_time: head?.shutdownTime ?? null, off_days: head?.offDays ?? null,
  };
  const rows: Record<string, unknown>[] = [{ user_id: userId, tbl: "derived", id: "prefs", data: prefs, day: null, updated_at: nowISO(), deleted_at: null }];
  if (body) {
    rows.push({ user_id: userId, tbl: "derived", id: "body_plan", day: null, updated_at: nowISO(), deleted_at: null,
      data: { made: nowISO(), missed: body.missed, days: body.days.map((p) => ({ date: p.date, workout: p.workout,
        blocks: p.blocks.map((b) => ({ key: b.key, title: b.title, start: b.start != null ? hm(b.start) : null, minutes: b.minutes, done: !!b.done,
          steps: b.steps.map((s) => ({ label: s.label, value: s.value, done: !!s.done })) })) })) } });
  }
  const sig = JSON.stringify(rows.map((r) => r.data)).replace(/"made":"[^"]*"/, "");
  if (sig === lastDerived) return;
  const { error } = await supabase.from("nest_rows").upsert(rows, { onConflict: "user_id,tbl,id" });
  if (error) throw new Error(error.message);
  lastDerived = sig;
}

/** Claude's side: proposals, calendar and flagged mail. */
export async function pullClaude() {
  const { flushOutbox, refreshProposals } = await import("./proposals");
  const errors: string[] = [];
  const part = async (f: () => Promise<void>) => { try { await f(); } catch (e) { errors.push((e as Error).message || String(e)); } };
  await part(async () => { await flushOutbox(); await refreshProposals(); });
  await part(async () => {
    await flushAnswers(); // his answers go up first (Dec 10)
    const A = await import("./adds"); // his plans for Google Calendar too (Dec 11), and what Claude did with them
    await A.flushAdds().catch(() => 0);
    await A.pullAdds().catch(() => undefined);
    await pullCalendar();
  });
  await part(async () => { const { pullTalk } = await import("./talk"); await pullTalk(); }); // Claude's answers in Talk (Dec 10)
  await part(pullMail);
  await part(pullMoney);
  await part(async () => { const { askedLately, syncBank } = await import("./bank"); if (!askedLately()) await syncBank().catch(() => undefined); }); // quiet: the Bank card shows its own state
  if (errors.length) throw new Error(errors.join(" · "));
}

async function pullCalendar() {
  const from = addDays(today(), -1), to = addDays(today(), 36); // five weeks, for Coming up (Dec 29)
  const BASE = "google_id,day,start_time,end_time,title,all_day,calendar";
  type Row = { google_id: string; day: string; start_time: string | null; end_time: string | null; title: string; all_day: boolean; calendar?: string | null; rsvp?: string | null; location?: string | null; drive_min?: number | null };
  // His answers, places and drive times (0007); before that's in, the plain copy.
  const get = async (cols: string) => { const r = await supabase.from("calendar_cache").select(cols).gte("day", from).lte("day", to); return { data: (r.data ?? []) as unknown as Row[], error: r.error }; };
  let cal = await get(BASE + ",rsvp,location,drive_min");
  if (cal.error) cal = await get(BASE);
  if (cal.error) throw new Error(cal.error.message);
  const { layAdds, mainCalendar } = await import("./adds");
  const main = await mainCalendar();
  const rows = layAdds(laySaid(cal.data.filter((e) => !isHold(e)).map((e) => ({
    id: e.google_id + "|" + e.day, day: e.day, start: e.start_time, end: e.end_time, title: evTitle(e.title), all_day: e.all_day,
    calendar: e.calendar ?? null, rsvp: e.rsvp ?? null, location: e.location ?? null, drive: e.drive_min ?? null,
  }))), main);
  await db.transaction("rw", db.calendar, async () => {
    await db.calendar.clear();
    await db.calendar.bulkPut(rows);
  });
}

/** Phase 6: the money summary Claude leaves each morning (absent until migration 0005 is run: skipped quietly). */
async function pullMoney() {
  const r = await supabase.from("money_summary").select("data,updated_at").maybeSingle();
  if (r.error) { if (/money_summary|relation|schema cache/i.test(r.error.message)) return; throw new Error(r.error.message); }
  if (r.data?.data) { const { saveMoney } = await import("./money"); await saveMoney(r.data.data, r.data.updated_at); }
}

async function pullMail() {
  const { flushOutbox } = await import("./proposals");
  await flushOutbox(); // dismissals first, so a dismissed note doesn't come back
  const dismissed = new Set((await db.outbox.toArray()).filter((o) => o.table === "mail_items").map((o) => o.row_id));
  const mail = await supabase.from("mail_items").select("id,received,sender,subject,ask,due,link,created_at,dismissed_at")
    .is("dismissed_at", null).gte("created_at", new Date(Date.now() - 7 * 864e5).toISOString()).order("created_at", { ascending: false }).limit(60);
  if (mail.error) throw new Error(mail.error.message);
  await db.transaction("rw", db.mail, async () => { await db.mail.clear(); await db.mail.bulkPut((mail.data ?? []).filter((m) => !dismissed.has(m.id))); });
}

/** Testing mode: when Claude marks a report fixed (through its door), bring the status down. */
async function pullReports() {
  if (!(await db.reports.count())) return;
  const r = await supabase.from("nest_rows").select("id,status:data->>status,fix_note:data->>fix_note,fixed_at:data->>fixed_at")
    .eq("tbl", "reports").is("deleted_at", null).limit(300);
  if (r.error) throw new Error(r.error.message);
  for (const row of (r.data ?? []) as { id: string; status: string | null; fix_note: string | null; fixed_at: string | null }[]) {
    const local = await db.reports.get(row.id);
    if (!local || !row.fixed_at || row.fixed_at <= (local.status_at ?? "")) continue;
    if (local.status === row.status && local.fix_note === row.fix_note) continue;
    await db.reports.update(row.id, { status: (row.status as "open" | "fixed" | "later") ?? local.status, fix_note: row.fix_note, fixed_at: row.fixed_at, status_at: row.fixed_at });
  }
}

/** ✕ on a flagged email: gone here now, and queued for the cloud (sent when signed in and online). */
export async function dismissMail(id: string) {
  await db.mail.delete(id);
  if (!CLOUD) return;
  await db.outbox.put({ op_id: crypto.randomUUID(), table: "mail_items", row_id: id, patch: { dismissed_at: nowISO() }, queued_at: nowISO() });
  const { flushOutbox } = await import("./proposals");
  void flushOutbox();
}

/* ---------- restore from the cloud (a new phone, or after "Reset") ---------- */

export async function cloudCounts(): Promise<Record<string, number> | null> {
  if (!CLOUD || !session) return null;
  const out: Record<string, number> = {};
  for (const t of ["tasks", "blocks", "fit"]) {
    const { count, error } = await supabase.from("nest_rows").select("id", { count: "exact", head: true }).eq("tbl", t).is("deleted_at", null);
    if (error) return null;
    out[t] = count ?? 0;
  }
  return out;
}

/** Adds the cloud copy to this phone. Rows already here stay as they are, except in `cloudWins` tables,
    where the cloud's version replaces this phone's. Returns how many rows were written. */
export async function restoreFromCloud(opts: { cloudWins?: string[]; tables?: string[]; got?: Set<string> } = {}): Promise<number> {
  if (!CLOUD || !session) throw new Error("Sign in first");
  let n = 0;
  for (const t of SYNC_TABLES) {
    if (opts.tables && !opts.tables.includes(t)) continue;
    const wins = opts.cloudWins?.includes(t) ?? false, page = t === "photos" ? 12 : 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await supabase.from("nest_rows").select("id,data").eq("tbl", t).is("deleted_at", null)
        .order("id").range(from, from + page - 1);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      const table = db.table(t);
      const kp = table.schema.primKey.keyPath as string;
      const have = wins ? new Set<string>() : new Set((await table.toCollection().primaryKeys()).map(String));
      const add = data.filter((r) => !have.has(String((r.data as Record<string, unknown>)[kp] ?? r.id))).map((r) => r.data);
      if (add.length) {
        await db.transaction("rw", table, async (tx) => { (tx as unknown as Record<string, unknown>)[QUIET] = true; await table.bulkPut(add); });
      }
      for (const r of add) opts.got?.add(t + SEP + String((r as Record<string, unknown>)[kp]));
      n += add.length;
      if (data.length < page) break;
    }
  }
  return n;
}

export async function signOut() {
  await supabase.auth.signOut();
  patch({ signedIn: false, email: "", claimed: false });
}
