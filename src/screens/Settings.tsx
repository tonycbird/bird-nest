import { MenuButton } from "../ui/SidePanel";
import { useEffect, useRef, useState } from "react";
import { checkForUpdate } from "../lib/update";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../lib/db";
import { counts, download, exportAll, markBackedUp, restoreAll, saveJSON, validate, type Backup } from "../lib/backup";
import { restoreBlock, trash } from "../lib/river";
import { DEFAULT_TZ } from "../lib/dayKey";
import { addDays, keyLabel, today } from "../lib/time";
import { WEEKDAY, blocksFor, dayShape, dowOf, loadWeek, resetWeek } from "../lib/week";
import { CLOUD } from "../lib/supabase";
import { canSpeak, prime, setVoice, speak, voiceName, voices } from "../lib/speak";
import { chirp } from "../lib/sound";
import { deviceName } from "../lib/device";
import { safetyCopies, safetyCopy } from "../lib/safety";
import { cloud, cloudCounts, others, restoreFromCloud, signOut as cloudSignOut, stuckRows, syncNow } from "../lib/sync";
import SignIn from "./SignIn";
import { TestingSettings } from "./Testing";
import { BuzzCard } from "./BuzzCard";
import { BankCard } from "./BankCard";
import { LiveCalCard } from "./LiveCalCard";
import { OnePressCard } from "./OnePressCard";
import { setFocus, useFocus } from "../lib/focus";
import { moneyOnNow } from "./MoneyDay";
import { calendarNames, DAY_DEFAULTS, pickedCalendars, type DayPrefs } from "../lib/autofill";
import { useToast } from "../lib/toast";
import { go, goTab } from "../head/useHead";
import { getMode, setMode, onTheme, resolve, sunLabel, type ThemeMode } from "../lib/theme";
import { setSetting, useSetting } from "../lib/settings";
import { fitApi, fitCounts, importFitness, readFitnessBackup, resetFitCache, type FitnessBackup } from "../body/host";
import { I, Icon } from "../ui/Icon";

function ago(iso: string | undefined): string {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

export default function Settings(props: { email: string; online: boolean }) {
  const focus = useFocus();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const last = useLiveQuery(async () => (await db.settings.get("last_backup"))?.value as string | undefined, []);
  const stats = useLiveQuery(async () => ({
    blocks: await db.blocks.filter((b) => !b.deleted_at).count(),
    steps: await db.steps.filter((s) => !s.deleted_at).count(),
    tasks: await db.tasks.count(),
  }), [], { blocks: 0, steps: 0, tasks: 0 });
  const bin = useLiveQuery(() => trash(), [], []);
  const [pending, setPending] = useState<Backup | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const fitFile = useRef<HTMLInputElement>(null);
  const [fitPending, setFitPending] = useState<FitnessBackup | null>(null);
  const fit = useLiveQuery(() => fitCounts(), [], { docs: 0, months: 0 });
  const [copies, setCopies] = useState<{ at: string; why: string }[]>([]);
  useEffect(() => { void safetyCopies().then(setCopies).catch(() => undefined); }, []);
  const stale = !last || Date.now() - Date.parse(last) > 7 * 864e5;

  async function backup() {
    const b = await exportAll();
    download(b);
    await markBackedUp();
    toast("⬇ Backup saved");
  }
  async function pick(f: File | undefined) {
    if (!f) return;
    try { setPending(validate(JSON.parse(await f.text()))); }
    catch (e) { toast("✕ " + (e as Error).message); }
    if (file.current) file.current.value = "";
  }
  async function restore() {
    if (!pending) return;
    const safety = await restoreAll(pending);
    setPending(null);
    await resetFitCache();
    toast("⬆ Restored", async () => { await restoreAll(safety); await resetFitCache(); });
  }
  async function pickFit(f: File | undefined) {
    if (!f) return;
    try { setFitPending(readFitnessBackup(JSON.parse(await f.text()))); }
    catch (e) { toast("✕ " + (e as Error).message); }
    if (fitFile.current) fitFile.current.value = "";
  }
  async function importFit() {
    if (!fitPending) return;
    const safety = await exportAll();
    const r = await importFitness(fitPending);
    setFitPending(null);
    toast(`🏋 Imported · ${r.sessions} workouts`, async () => { await restoreAll(safety); await resetFitCache(); });
  }
  return (
    <>
      <header className="top">
        <MenuButton />
        <div className="grow"><h1 className="sentence">Settings</h1></div>
        <button className="iconbtn" aria-label="Back to Today" onClick={() => goTab("today")}><Icon n="close" size={20} tone={false} /></button>
      </header>

      <Look />
      <DayCard />
      <BuzzCard />
      <OnePressCard />
      <LaterCard />
      {focus.money && <BankCard />}
      <TestingSettings />

      <div className="lbl">Your data</div>
      <div className="card">
        <div className="kv"><span>Stored</span><span className="muted">On this {deviceName()}</span></div>
        <div className="kv"><span>Blocks · steps</span><span className="muted">{stats.blocks} · {stats.steps}</span></div>
        <div className="kv"><span>Tasks</span><span className="muted">{stats.tasks}</span></div>
        <div className="kv"><span>Last backup</span><span className="muted" style={stale ? { color: "var(--warn-ink)", fontWeight: 700 } : undefined}>{stale && <I n="warn" />} {ago(last)}</span></div>
      </div>
      {stale && <p className="quiet" style={{ marginTop: 8 }}>Back up weekly. Save it to Files or iCloud.</p>}
      <div className="stack" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={backup}><I n="download" /> Back up now</button>
        <button className="btn" onClick={() => file.current?.click()}><I n="upload" /> Restore from file</button>
        {copies.map((x) => <button key={x.at} className="btn" onClick={async () => { const b = await safetyCopy(x.at); if (b) saveJSON(b, `perch-copy-${x.at.slice(0, 10)}.json`); }}><I n="download" /> Safety copy, {new Date(x.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</button>)}
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
      {pending && (
        <div className="card" style={{ marginTop: 10 }}>
          <p><strong>Replace everything on this phone?</strong></p>
          <p className="quiet" style={{ marginTop: 4 }}>Backup from {pending.exported_at.slice(0, 10)} · {counts(pending).blocks} blocks · {counts(pending).tasks ?? 0} tasks</p>
          <div className="sheet-actions">
            <button className="btn" onClick={() => setPending(null)}>Cancel</button>
            <button className="btn primary" onClick={restore}><I n="upload" /> Restore</button>
          </div>
        </div>
      )}

      <div className="lbl">Head</div>
      <button className="btn" style={{ width: "100%" }} onClick={() => { go("settings"); goTab("head"); }}><I n="settings" /> Head settings</button>

      {focus.extras && <>{/* Body waits under Extras (Dec 13) */}
      <div className="lbl">Body</div>
      <div className="card">
        <div className="kv"><span>Fitness data</span><span className="muted">{fit.docs ? `${fit.months} months of logs` : "Not set up yet"}</span></div>
      </div>
      <div className="stack" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => fitFile.current?.click()}><I n="upload" /> Import Bird Fitness backup</button>
        <input ref={fitFile} type="file" accept="application/json,.json" hidden onChange={(e) => void pickFit(e.target.files?.[0])} />
        {fit.docs > 0 && <button className="btn" onClick={() => { const b = fitApi()?.exportAll(); if (b) saveJSON(b, `bird-fitness-backup-${new Date().toISOString().slice(0, 10)}.json`); }}><I n="download" /> Fitness-only backup</button>}
      </div>
      {fitPending && (
        <div className="card" style={{ marginTop: 10 }}>
          <p><strong>Replace Body data with this backup?</strong></p>
          <p className="quiet" style={{ marginTop: 4 }}>From {String((fitPending as { exportedAt?: string }).exportedAt || "").slice(0, 10) || "an older export"} · {Object.values(fitPending.logs || {}).reduce((n, m) => n + Object.keys((m as { sessions?: object }).sessions || {}).length, 0)} workouts · {Object.keys(fitPending.logs || {}).length} months</p>
          <div className="sheet-actions">
            <button className="btn" onClick={() => setFitPending(null)}>Cancel</button>
            <button className="btn primary" onClick={importFit}><I n="upload" /> Import</button>
          </div>
        </div>
      )}
      </>}

      <div className="lbl">Trash from your days · {bin.length}</div>
      <button className="btn" style={{ width: "100%" }} onClick={() => setShowTrash(!showTrash)}>{showTrash ? "Hide" : "Show"}</button>
      {showTrash && (
        <div className="card" style={{ marginTop: 8 }}>
          {bin.length === 0 && <p className="quiet">Empty.</p>}
          {bin.slice(0, 30).map((b) => (
            <div key={b.id} className="kv">
              <span>{b.icon} {b.title} <span className="quiet">· {keyLabel(b.day)}</span></span>
              <button aria-label="Restore" className="btn sm" onClick={async () => { await restoreBlock(b.id); toast("↺ Restored"); }}><I n="undo" /></button>
            </div>
          ))}
        </div>
      )}

      <CloudCard />

      <div className="lbl">App</div>
      <div className="card">
        <div className="kv"><span>Time zone</span><span className="muted">{DEFAULT_TZ}</span></div>
        <div className="kv"><span>Network</span><span className="muted">{props.online ? "Online" : "Offline"}</span></div>

        <div className="kv"><span>Version</span><span className="muted">{__BUILD__}</span></div>
      </div>
      <div className="stack" style={{ marginTop: 10 }}>
        <button className="btn" onClick={async () => { if (!(await checkForUpdate())) toast("✓ Up to date"); }}><I n="refresh" /> Check for update</button>

      </div>
    </>
  );
}

function since(iso: string): string {
  if (!iso) return "Not yet";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? "Just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
}

/** ☁ Claude: sign in once so Claude can read the plan and send suggestions. Perch works the same without it. */
function CloudCard() {
  const c = cloud.use();
  const toast = useToast();
  const [connecting, setConnecting] = useState(false);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  if (!CLOUD) return null;
  return (
    <>
      <div className="lbl">Claude</div>
      <div className="card">
        <div className="kv"><span>Connected</span><span className="muted">{c.signedIn ? c.email : "No"}</span></div>
        {c.signedIn && <>
          <div className="kv"><span>Claude's door</span><span className="muted">{c.claimed ? "Open" : "Waiting"}</span></div>
          <div className="kv"><span>Last sync</span><span className="muted">{c.busy ? "Syncing…" : since(c.lastSync)}</span></div>
          {others().map((o) => <div key={o.id} className="kv"><span>Also on</span><span className="muted">{o.name}{o.day === today() ? "" : ` · ${since(o.day + "T12:00:00")}`}</span></div>)}
          <div className="kv"><span>Waiting to go up</span><span className="muted">{c.pending}</span></div>
          {Object.keys(stuckRows()).length > 0 && <div className="kv"><span>Couldn't go up</span><span className="muted" title={Object.values(stuckRows()).join(" · ")}>{Object.keys(stuckRows()).length} {Object.keys(stuckRows()).length === 1 ? "row" : "rows"}</span></div>}
          {c.error && <div className="kv"><span>Problem</span><span className="muted" style={{ color: "var(--warn-ink)" }}>{c.error}</span></div>}
        </>}
      </div>
      {!c.signedIn && !connecting && <p className="quiet" style={{ marginTop: 8 }}>Sign in once so Claude can plan your mornings. Perch works the same without it.</p>}
      <div className="stack" style={{ marginTop: 10 }}>
        {!c.signedIn && !connecting && <button className="btn primary" onClick={() => setConnecting(true)}><I n="sync" /> Connect Claude</button>}
        {!c.signedIn && connecting && <div className="card"><SignIn compact onDone={() => { setConnecting(false); toast("☁ Connected"); }} /></div>}
        {c.signedIn && <button className="btn" disabled={c.busy} onClick={async () => toast((await syncNow()) ? "☁ Synced" : "☁ Couldn't sync")}><I n="refresh" /> Sync now</button>}
        {c.signedIn && !counts && <button className="btn" onClick={async () => setCounts(await cloudCounts())}><I n="sync" /> What's in the cloud?</button>}
        {c.signedIn && counts && <div className="card">
          <div className="kv"><span>Tasks</span><span className="muted">{counts.tasks}</span></div>
          <div className="kv"><span>Blocks</span><span className="muted">{counts.blocks}</span></div>
          <div className="kv"><span>Fitness docs</span><span className="muted">{counts.fit}</span></div>
          <button className="btn" style={{ marginTop: 8, width: "100%" }} onClick={async () => { try { const n = await restoreFromCloud(); if (n) await resetFitCache(); toast(`⬇ Added ${n} rows from the cloud`); } catch (e) { toast("⚠ " + (e as Error).message); } }}><I n="download" /> Add missing rows to this phone</button>
        </div>}
        {c.signedIn && <button className="btn" onClick={async () => { await cloudSignOut(); toast("⎋ Signed out"); }}><I n="signout" /> Sign out</button>}
      </div>
    </>
  );
}

/** What lands on the River by itself: the workout on gym days, and events from the calendars he picks. */
function DayCard() {
  const saved = useSetting<Partial<DayPrefs>>("day", {});
  const names = useLiveQuery(async () => calendarNames(await db.calendar.toArray()), [], [] as string[]);
  const p: DayPrefs = { ...DAY_DEFAULTS, ...saved };
  const picked = pickedCalendars(p, names);
  const set = (patch: Partial<DayPrefs>) => void setSetting("day", { ...p, ...patch });
  const f = useFocus();
  const flip = (n: string, on: boolean) => { const s = new Set(picked); if (on) s.add(n); else s.delete(n); set({ calendars: [...s] }); };
  return (
    <>
      <div className="lbl">Your day</div>
      <div className="card">
        <label className="kv"><span><I n="river" /> Your usual week</span><input type="checkbox" checked={p.week} onChange={(e) => set({ week: e.target.checked })} /></label>
        <label className="kv"><span><I n="lift" /> Workout on gym days</span><input type="checkbox" checked={p.workout} onChange={(e) => set({ workout: e.target.checked })} /></label>
        <label className="kv"><span><I n="quiet" /> Steps on Morning, Study, Wind down</span><input type="checkbox" checked={!f.lighter} onChange={(e) => setFocus({ lighter: !e.target.checked })} /></label>
        {names.map((n) => (
          <label key={n} className="kv"><span className="kv-name"><I n="calendar" /> {n}</span><input type="checkbox" checked={picked.has(n)} onChange={(e) => flip(n, e.target.checked)} /></label>
        ))}
      </div>
      <p className="quiet" style={{ marginTop: 8 }}>These land on your day by themselves.</p>
      <LiveCalCard />
      {p.week && <WeekCard />}
    </>
  );
}

/** His week at a glance. Changes happen on the River: tap a block → Every Wednesday. */
function WeekCard() {
  const toast = useToast();
  const changed = useSetting<unknown>("week", null);
  const week = useLiveQuery(() => loadWeek(), [changed], null);
  if (!week) return null;
  const t = today();
  const start = addDays(t, -dowOf(t));
  return (
    <>
      <div className="card" style={{ marginTop: 10 }}>
        {WEEKDAY.map((name, i) => {
          const d = addDays(start, i);
          const gym = blocksFor(week, d).find((b) => b.gym);
          const shape = dayShape(week, d, gym ? { title: "Gym", start: gym.end } : null);
          return <div key={name} className="kv"><span className="kv-name"><b style={{ fontWeight: 750 }}>{name.slice(0, 3)}</b> · {shape.title}</span></div>;
        })}
      </div>
      <p className="quiet" style={{ marginTop: 8 }}>To change a day, tap a block on Today, then "Every …".</p>
      {changed != null && <button className="btn" style={{ width: "100%", marginTop: 8 }} onClick={async () => toast("↺ Back to your usual week", await resetWeek(today()))}><I n="undo" /> Back to the week you first gave</button>}
    </>
  );
}

/** Light by day, dark at night, or pinned to one. */
function Look() {
  const [mode, setM] = useState<ThemeMode>(getMode());
  const [, redraw] = useState(0);
  useEffect(() => onTheme(() => redraw((n) => n + 1)), []);
  const details = useSetting<boolean>("details", false);
  const f = useFocus();
  const [vs, setVs] = useState(() => voices()); // the phone hands its voices over a moment late
  useEffect(() => { const t = window.setTimeout(() => setVs(voices()), 700); return () => window.clearTimeout(t); }, []);
  const sun = sunLabel();
  const opts: [ThemeMode, string][] = [["auto", "Follow the sun"], ["light", "Light"], ["dark", "Dark"]];
  return (
    <>
      <div className="lbl">Look</div>
      <div className="card">
        <div className="seg" role="radiogroup" aria-label="Look" style={{ width: "100%", display: "flex" }}>
          {opts.map(([m, l]) => (
            <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} style={{ flex: 1 }} onClick={() => { setMode(m); setM(m); }}>{l}</button>
          ))}
        </div>
        <p className="quiet" style={{ marginTop: 10 }}>
          {mode === "auto" ? `Light from ${sun.rise} to ${sun.set}, dark the rest. Now: ${resolve() === "light" ? "light" : "dark"}.` : mode === "light" ? "Always light." : "Always dark."}
        </p>
        <label className="kv" style={{ marginTop: 6 }}><span>The bird on Today</span><input type="checkbox" checked={f.bird} onChange={(e) => setFocus({ bird: e.target.checked })} /></label>
        <label className="kv"><span>Little chirps when things get done</span><input type="checkbox" checked={f.sounds} onChange={(e) => { setFocus({ sounds: e.target.checked }); if (e.target.checked) chirp("ring", true); }} /></label>
        {canSpeak() && <div className="kv"><span>Perch's voice</span><span className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
          {vs.length > 1 && <select className="field sm" style={{ maxWidth: 150 }} aria-label="Perch's voice" value={voiceName()} onChange={(e) => { setVoice(e.target.value); void speak(["Hi Anthony. I'm Perch."]); redraw((n) => n + 1); }}><option value="">Best one</option>{vs.slice(0, 14).map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}</select>}
          <button className="btn sm" onClick={() => { prime(); void speak(["Hi Anthony. I'm Perch."]); }}><I n="play" tone={false} /> Hear it</button></span></div>}
        <label className="kv"><span>Show details</span><input type="checkbox" checked={details} onChange={(e) => void setSetting("details", e.target.checked)} /></label>
      </div>
    </>
  );
}

/** Scheduling first (Dec 9). Money and groceries wait here, nothing deleted, until he turns them back on. */
function LaterCard() {
  const f = useFocus();
  return (
    <>
      <div className="lbl">Coming later</div>
      <div className="card">
        <p className="quiet" style={{ marginBottom: 6 }}>Scheduling first. Turn these back on when you're ready; nothing was deleted. Extras: Body, What now, Ramble, Plan my day, Weekly review, Anytime, Someday and more task fields.</p>
        <label className="kv"><span><I n="coin" /> Money</span><input type="checkbox" checked={f.money} onChange={(e) => (e.target.checked ? void moneyOnNow() : setFocus({ money: false }))} /></label>
        <label className="kv"><span><I n="groceries" /> Groceries</span><input type="checkbox" checked={f.grocery} onChange={(e) => setFocus({ grocery: e.target.checked })} /></label>
        <label className="kv"><span><I n="layers" /> Extras</span><input type="checkbox" checked={f.extras} onChange={(e) => setFocus({ extras: e.target.checked })} /></label>
      </div>
    </>
  );
}
