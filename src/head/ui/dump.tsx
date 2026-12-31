import { doerFor, type Doer } from "../../lib/dump-do";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { pickDay, pickTime } from "../../ui/DayPicker";
import { planTime } from "../../lib/talk";
import { clock } from "../../lib/talk-words";
import { once } from "../../lib/once";
import * as C from "../core/clearhead.js";
import * as H from "../store";
import { toast } from "../../lib/toast";
import { closeOverlay, useHeadData, useHeadSettings } from "../useHead";
import { moveItem, planDump, sortDump, type DumpDest, type DumpItem, type DumpProject } from "../dump-sort";
import { Check } from "./bits";
import { FlowFoot, FlowShell } from "./flows";
import { openSheet } from "./sheets";
import { DatePicker, MovePicker, type MoveResult, type WhenResult } from "./pickers";
import { openMenu } from "./actions";
import { useDictation } from "./ramble";
import { I, Icon, type IconName } from "../../ui/Icon";
import { colorFor, taskIcon, blockLook } from "../../ui/colors";
import { useLiveQuery } from "dexie-react-hooks";
import { loadDay, type RiverBlock } from "../../lib/river";
import { minutes, nowHHMM, shortTime } from "../../lib/time";
import { endOf } from "../../lib/coach";
import { groceryOn } from "../../lib/focus";
import { secondLook } from "../../lib/ai-sort";
import { putAwayItems } from "../put-away";

/* Brain dump: get everything out of your head in one place, then let Perch separate it.
   1) Write or talk, run-on is fine.  2) Perch splits it into things and sorts each one:
   today, a date, no date yet, shopping, someday, or just a thought.  3) Fix anything, put it all away.
   4) Today's things land on Today, loose (Dec 30; from Nov 19 to then Perch gave each one a time). "Lay it out" there puts them where
      they fit, when he asks. */

const DRAFT = "nest-dump-draft";
const loadDraft = () => { try { return localStorage.getItem(DRAFT) || ""; } catch { return ""; } };
/** A dump he started and didn't put away (Today shows it, so it's never forgotten). */
export function dumpWaiting(): string { return loadDraft().trim(); }

/** One-press dump (N3): the next time the dump opens, it sorts right away (what he said on the Action button). */
let sortOnNextOpen = false;
export function sortWhenOpened() { sortOnNextOpen = true; }

/** Quick add hands a long, many-things line over to the dump. */
export function sendToDump(t: string) {
  const old = loadDraft().trim();
  saveDraft(old ? old + "\n\n" + t : t); // its own paragraph: its own "tomorrow:" header (Dec 14)
}
const saveDraft = (t: string) => { try { if (t) localStorage.setItem(DRAFT, t); else localStorage.removeItem(DRAFT); } catch { /* private mode */ } };

const SECTIONS: { d: DumpDest; label: string; icon: IconName; color: string }[] = [
  { d: "event", label: "Your calendar", icon: "calendar", color: "var(--accent)" },
  { d: "do", label: "Perch will do", icon: "perch", color: "var(--accent)" },
  { d: "today", label: "Today", icon: "today", color: "var(--accent)" },
  { d: "date", label: "Coming up", icon: "calendar", color: "var(--c-stretch)" },
  { d: "later", label: "No date yet", icon: "inbox", color: "var(--c-head)" },
  { d: "shop", label: "Shopping", icon: "groceries", color: "var(--c-home)" },
  { d: "someday", label: "Someday", icon: "sleep", color: "var(--c-rest)" },
  { d: "pray", label: "Prayer list", icon: "pray", color: "var(--c-people)" },
  { d: "fact", label: "Perch remembers", icon: "idea", color: "var(--c-head)" },
  { d: "thought", label: "Thoughts", icon: "talk", color: "var(--c-cal)" },
];

/** The words, once they've stopped changing for a moment. */
function useSettled(v: string, ms: number): string {
  const [x, setX] = useState(v);
  useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return x;
}
function useDump(onDone?: (ids: string[]) => void, planToday = false) {
  const { data } = useHeadData();
  const s = useHeadSettings();
  const [text, setText] = useState(loadDraft);
  const [items, setItems] = useState<DumpItem[] | null>(null);
  const [projects, setProjects] = useState<DumpProject[]>([]);
  useEffect(() => { saveDraft(text); }, [text]);
  // What Talk heard goes into the draft itself (and the phone's storage) right away, so closing the screen mid-sentence keeps it.
  const dict = useDictation((said) => { const x = loadDraft(); const v = (x && !/\s$/.test(x) ? x + " " : x) + said; saveDraft(v); setText(v); });
  // What the box shows: what's written, and what he's saying right now.
  const shown = dict.interim ? `${text}${text && !/\s$/.test(text) ? " " : ""}${dict.interim}` : text;
  const later = useSettled(shown, shown.length > 400 ? 300 : 40); // the count waits for a breath, so a long dump never slows his typing
  // Bills, lists, his week: what Perch needs to know "I'm off Friday" and "paid Chase" are for it to do (lib/dump-do.ts).
  const [doer, setDoer] = useState<Doer | null>(null);
  useEffect(() => { let live = true; void doerFor(data).then((d) => { if (live) setDoer(() => d); }).catch(() => undefined); return () => { live = false; }; }, [data]);
  const found = useMemo(() => (later.trim() ? sortDump(later, data, s, doer).length : 0), [later, data, s, doer]);
  const type = (v: string) => { if (dict.on || dict.interim) dict.drop(); setText(v); };
  const kept = (items ?? []).filter((i) => i.keep);

  // The phone sorts it at once, offline (Dec 29). Then a second look, and only a row the phone cut wrong changes (lib/ai-sort.ts).
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const look = useRef(0), touched = useRef(new Set<string>());
  const stopLook = () => { look.current++; setChecking(false); };
  useEffect(() => () => { look.current++; }, []);
  // Before noon, a dump is for today: things with no day said land in Today (move any with the arrow).
  const morning = () => planToday && new Date().getHours() < 12;
  const settle = (i: DumpItem) => (morning() && i.dest === "later" && !i.when && !i.projectId && !i.newProject ? moveItem(i, "today") : i);
  const sort = async () => {
    if (busy) return;
    setBusy(true);
    // Still listening? Stop, and wait for the last words (Dec 29: they used to land after the list was made).
    const tail = dict.on || dict.interim ? await dict.finish() : "", x = loadDraft(), all = tail ? (x && !/\s$/.test(x) ? x + " " : x) + tail : text;
    if (tail) { saveDraft(all); setText(all); }
    // His lists, read now. Opened from Talk, the dump sorts itself at once, before this screen has them: until Dec 30 those dumps
    // were sorted as if he had no projects, no lists and nothing on them.
    const [his, prefs] = await Promise.all([H.loadData(), H.loadSettings()]);
    const plan = planDump(all, his, prefs, { doer: await doerFor(his).catch(() => null) });
    touched.current = new Set();
    setItems(plan.items.map(settle));
    setProjects(plan.projects);
    setBusy(false);
    const run = ++look.current;
    setChecking(true);
    const fixes = await secondLook(all, plan, his, prefs).catch(() => []);
    if (look.current !== run) return; // put away, or gone back: too late to change anything
    setChecking(false);
    for (const f of fixes) if (!f.out.some((id) => touched.current.has(id))) setItems((xs) => {
      const at = xs?.findIndex((i) => f.out.includes(i.id)) ?? -1;
      return !xs || at < 0 ? xs : [...xs.slice(0, at), ...f.in.map(settle), ...xs.slice(at).filter((i) => !f.out.includes(i.id))];
    });
  };
  const update = (id: string, patch: Partial<DumpItem> | ((it: DumpItem) => DumpItem)) => {
    touched.current.add(id); // his now: a second look leaves it alone
    setItems((xs) => (xs ?? []).map((x) => (x.id === id ? (typeof patch === "function" ? patch(x) : { ...x, ...patch }) : x)));
  };
  const updateProject = (key: string, patch: Partial<DumpProject>) => setProjects((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const back = () => { stopLook(); setItems(null); setProjects([]); };

  async function putAway(closing = false) {
    stopLook();
    const { ids, parts, undo: undoAll } = await putAwayItems(kept, projects, data);
    saveDraft("");
    setText("");
    back();
    // Today's things land loose, where he can see them and put them where they fit (Dec 30: "stop being so locked into things").
    const where2 = parts.length ? " · " + parts.join(" · ") : "";
    toast(closing ? `✓ Saved ${kept.length}${where2}` : `✓ ${kept.length} put away${where2}`, undoAll);
    onDone?.(ids);
  }
  return { text, shown, type, setText, items, setItems, projects, updateProject, back, found, kept, sort, update, putAway, dict, busy, checking };
}
type Dump = ReturnType<typeof useDump>;

/** Sort: the phone does it, at once. (It only waits for his last words.) */
function SortButton({ d }: { d: Dump }) {
  return d.busy
    ? <button className="btn primary" disabled aria-busy="true">One second…</button>
    : <button className="btn primary" disabled={!d.found && !d.dict.on} onClick={() => void d.sort()}>{d.dict.on ? "Done" : "Sort"}{d.found ? ` · ${d.found}` : ""} <I n="chevR" /></button>;
}

/** The page he empties his head onto. It grows with him, and the newest words stay in sight. */
function DumpBox({ d }: { d: Dump }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = box.current; if (el && d.dict.on) el.scrollTop = el.scrollHeight; }, [d.shown, d.dict.on]);
  return (
    <textarea ref={box} className={"dump" + (d.dict.on ? " hearing" : "")} autoFocus aria-label="Brain dump" value={d.shown} onChange={(e) => d.type(e.target.value)}
      placeholder={"Everything on your mind, any order. Tomorrow at 6:30 in the morning meeting with TJ, call Dave about the quote, out of milk and diapers, Greek reading due Friday…"} />
  );
}

function WriteStep({ d, bare }: { d: Dump; bare?: boolean }) {
  return (
    <>
      {!bare && <><h2>Empty your head</h2><p className="lede">Type or talk, run-on is fine. Perch sorts it.</p></>}
      <DumpBox d={d} />
      <div className="dump-tools">
        {d.dict.supported
          ? <button className={"btn dump-mic" + (d.dict.on ? " rec" : "")} aria-pressed={d.dict.on} onClick={d.dict.on ? d.dict.stop : d.dict.start}>{d.dict.on ? <><span className="talk-ear"><i /><i /><i /></span> Listening · Pause</> : <><I n="mic" /> {d.shown.trim() ? "Keep talking" : "Talk"}</>}</button>
          : <span className="quiet">Tip: the mic on your keyboard works here.</span>}
      </div>
    </>
  );
}

function SortStep({ d }: { d: Dump }) {
  const { data } = useHeadData();
  const items = d.items ?? [];
  async function move(it: DumpItem) {
    const go = (dest: DumpDest, date?: string | null) => d.update(it.id, (x) => moveItem(x, dest, date));
    const inProject = !!(it.projectId || it.newProject);
    await openMenu(it.title, [
      ...(it.time && it.when ? [{ text: "Your calendar", icon: "calendar", run: () => go("event") }] : []),
      { text: "Today", icon: "today", run: () => go("today") },
      { text: "Tomorrow", icon: "morning", run: () => go("date", C.addDays(C.today(), 1)) },
      { text: "Pick a day", icon: "calendar", run: async () => { const r = await openSheet<WhenResult>(DatePicker, { value: it.when, mode: "when" }); if (r?.when) go(r.when === C.today() ? "today" : "date", r.when); else if (r?.someday) go("someday"); } },
      { text: "No date yet", icon: "inbox", run: () => go("later") },
      "-",
      { text: "Into a project or list", icon: "project", run: async () => { const r = await openSheet<MoveResult>(MovePicker, { title: "Where does it go?" }); if (r) d.update(it.id, { projectId: r.projectId, areaId: r.areaId, newProject: null, dest: it.dest === "shop" || it.dest === "thought" ? "later" : it.dest }); } },
      ...(inProject ? [{ text: "Not in a project", icon: "close", run: () => d.update(it.id, { projectId: null, newProject: null }) }] : []),
      "-",
      { text: "Shopping list", icon: "groceries", run: () => go("shop") },
      { text: "Someday", icon: "sleep", run: () => go("someday") },
      { text: "Prayer list", icon: "pray", run: () => go("pray") },
      { text: "Something to remember", icon: "idea", run: () => go("fact") },
      { text: "Just a thought", icon: "talk", run: () => go("thought") },
    ] as never);
  }
  // The day and the time on each row are buttons: tap, pick, done (Dec 29).
  const fixDay = async (it: DumpItem) => {
    const r = await pickDay({ title: it.title.length < 26 ? it.title : "Which day?", value: it.when ?? it.due, clear: it.dest === "event" ? undefined : "No day" });
    if (r === undefined) return;
    d.update(it.id, (x) => (r === null ? moveItem({ ...x, time: null, tod: null }, "later") : x.dest === "event" ? { ...x, when: r } : x.due && !x.when ? { ...x, due: r } : moveItem(x, r === C.today() ? "today" : "date", r)));
  };
  const fixTime = async (it: DumpItem) => {
    const t = await pickTime({ title: it.title.length < 26 ? it.title : "What time?", value: it.time, clear: it.dest === "event" ? undefined : "No time" });
    if (t === undefined) return;
    d.update(it.id, (x) => ({ ...x, ...timed(x, t), guess: false }));
  };
  const timed = (x: DumpItem, t: string | null): Partial<DumpItem> => ({ time: t, end: null, tod: t ? (t < "12:00" ? "morning" : t < "17:00" ? "afternoon" : "evening") : null, ...(t && !x.when ? { when: C.today(), dest: "today" as const } : {}) });
  const flip = (it: DumpItem) => d.update(it.id, (x) => ({ ...x, ...timed(x, turn(x.time!)) }));
  if (!items.length) return <><h2>Nothing to sort</h2><p className="lede">Go back and write a little more.</p></>;

  // Projects first (the ones this dump would make, then ones you have), then everything else by when.
  const offered = d.projects.filter((pr) => items.some((i) => i.newProject === pr.key));
  const liveNew = new Set(offered.filter((p) => p.on).map((p) => p.key));
  const inNew = (i: DumpItem) => !!i.newProject && liveNew.has(i.newProject);
  const existing = [...new Set(items.filter((i) => !inNew(i) && i.projectId && i.dest !== "shop" && i.dest !== "thought").map((i) => i.projectId!))]
    .map((id) => data.projects.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const loose = items.filter((i) => !inNew(i) && !(i.projectId && i.dest !== "shop" && i.dest !== "thought" && data.projects.get(i.projectId)));
  const row = (it: DumpItem, grouped: boolean) => <Row key={it.id} it={it} data={data} grouped={grouped} onChange={(p) => d.update(it.id, p)} onMove={() => void move(it)} onDay={() => void fixDay(it)} onTime={() => void fixTime(it)} onFlip={() => flip(it)} />;

  return (
    <>
      <h2>{d.kept.length} {d.kept.length === 1 ? "thing" : "things"}</h2>
      <p className="lede" role="status">{d.checking ? "Double-checking…" : "Tap anything to fix it. Uncheck what you don't want."}</p>
      {offered.map((pr) => {
        const steps = items.filter((i) => i.newProject === pr.key);
        return (
          <section key={pr.key} className={"hsec dsec dproj" + (pr.on ? "" : " off")}>
            <div className="dproj-head">
              <span className="d-ic" style={{ ["--k" as string]: "var(--c-head)" } as CSSProperties}><Icon n="project" size={15} /></span>
              <div className="grow">
                <div className="dproj-kick">New project{pr.deadline ? ` · due ${C.relLabel(pr.deadline)}` : ""}</div>
                <input className="d-in dproj-name" value={pr.name} aria-label="Project name" onChange={(e) => d.updateProject(pr.key, { name: e.target.value })} />
              </div>
              <input type="checkbox" className="switch" aria-label={`Make project ${pr.name}`} checked={pr.on} onChange={(e) => d.updateProject(pr.key, { on: e.target.checked })} />
            </div>
            {pr.on && <div className="tlist">{steps.map((it) => row(it, true))}</div>}
          </section>
        );
      })}
      {existing.map((p) => {
        const list = items.filter((i) => !inNew(i) && i.projectId === p.id && i.dest !== "shop" && i.dest !== "thought");
        return (
          <section key={p.id} className="hsec dsec">
            <div className="sec-head"><span style={{ color: "var(--c-head)", display: "inline-flex" }}><Icon n="project" size={16} /></span>{p.name} · {list.length}</div>
            <div className="tlist">{list.map((it) => row(it, true))}</div>
          </section>
        );
      })}
      {SECTIONS.map((sec) => {
        const list = loose.filter((i) => i.dest === sec.d);
        if (!list.length) return null;
        return (
          <section key={sec.d} className="hsec dsec">
            <div className="sec-head"><span style={{ color: sec.color, display: "inline-flex" }}><Icon n={sec.icon} size={16} /></span>{sec.label} · {list.length}</div>
            <div className="tlist">{list.map((it) => row(it, false))}</div>
          </section>
        );
      })}
    </>
  );
}

/** What kind of thing Perch does with it, as a picture. */
const doIcon = (it: DumpItem): IconName => { const a = it.act!; return a.k === "done" || a.k === "paid" || a.k === "groc" ? "check" : a.k === "remind" || a.k === "remindAt" || a.k === "wake" ? "bell" : a.k === "job" ? "job" : a.k === "study" || a.k === "studied" ? "study" : a.k === "waiting" ? "waiting" : a.k === "newlist" || a.k === "list" ? "doc" : a.k === "one" ? "star" : a.k === "debt" || a.k === "bill_amount" ? "coin" : "calendar"; };
const endAt = (it: DumpItem) => { const m = Math.min(minutes(it.time!) + (it.est ?? 60), 1439); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
/** The same clock, the other half of the day. */
const turn = (t: string) => { const m = (minutes(t) + 720) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
function Row({ it, data, grouped, onChange, onMove, onDay, onTime, onFlip }: { it: DumpItem; data: ReturnType<typeof useHeadData>["data"]; grouped: boolean; onChange: (p: Partial<DumpItem>) => void; onMove: () => void; onDay: () => void; onTime: () => void; onFlip: () => void }) {
  const [open, setOpen] = useState(false);
  const home = it.projectId ? data.projects.get(it.projectId) : null;
  const area = it.areaId ? data.areas.get(it.areaId) : null;
  const icon: IconName = it.dest === "shop" ? "groceries" : it.dest === "thought" ? "talk" : it.dest === "fact" ? "idea" : it.dest === "pray" ? "pray" : it.dest === "do" ? doIcon(it) : taskIcon(it.title, area?.icon);
  const meta: ReactNode[] = [];
  const dated = it.dest === "today" || it.dest === "date" || it.dest === "event" || it.dest === "later", day = it.when ?? null;
  const span = it.dest === "event" && it.time ? planTime({ start: it.time, end: it.end ?? endAt(it) }) : it.time ? clock(it.time) : it.tod;
  if (it.dest === "do" && it.hint) meta.push(<span key="do">{it.hint}</span>);
  if (it.dest === "shop" && it.when) meta.push(<span key="w"><I n="calendar" /> {C.relLabel(it.when)}</span>);
  if (it.due) meta.push(<button key="d" className="dr-b" aria-label={`Due ${C.relLabel(it.due)}. Change`} onClick={onDay}><I n="flag" /> Due {C.relLabel(it.due)}</button>);
  if (dated && (day || !it.due)) meta.push(<button key="w" className={"dr-b" + (day ? "" : " none")} aria-label={day ? `${C.relLabel(day)}. Change the day` : "Give it a day"} onClick={onDay}>{!day && <I n="calendar" />} {day ? (it.dest === "today" ? "Today" : C.relLabel(day)) : "Day"}</button>);
  if (dated && span) meta.push(<button key="t" className="dr-b" aria-label={`${span}. Change the time`} onClick={onTime}>{span}</button>);
  if (dated && it.guess && it.time) meta.push(<button key="g" className="dr-b flip" onClick={onFlip}>{clock(turn(it.time))}?</button>);
  if (it.place) meta.push(<span key="pl"><I n="place" /> {it.place}</span>);
  if (it.repeat) meta.push(<span key="r"><I n="refresh" /> {C.describeRule(it.repeat)}</span>);
  if (it.est && it.dest !== "event") meta.push(<span key="e"><I n="timer" /> {C.fmtMinutes(it.est)}</span>);
  if (grouped && it.dest === "someday") meta.push(<span key="s"><I n="sleep" /> Someday</span>);
  if (!grouped && home) meta.push(<span key="p"><I n="project" /> {home.name}</span>);
  else if (!grouped && area && it.dest !== "shop" && it.dest !== "thought") meta.push(<span key="a">{area.name}</span>);
  if (it.notes) meta.push(<button key="n" className="dr-b" aria-expanded={open} onClick={() => setOpen(!open)}><I n="doc" /> Note</button>);
  if (it.have) meta.unshift(<span key="have"><I n="check" /> {it.have}</span>); // he has it already: left out, or the one he has gets what's new
  return (
    <div className={"task drow" + (it.keep ? "" : " off")}>
      <Check on={it.keep} onToggle={(v) => onChange({ keep: v })} label={it.keep ? "Leave out" : "Keep"} />
      <span className="d-ic" style={{ ["--k" as string]: colorFor(icon, "head") } as CSSProperties}><Icon n={icon} size={15} /></span>
      <div className="t-body">
        {it.dest === "do" ? <div className="d-in d-said">{it.title}</div> : <WrapField value={it.title} label="Name" onChange={(title) => onChange({ title })} />}
        {meta.length > 0 && <div className="t-meta">{meta}</div>}
        {open && it.notes && <p className="dr-note">{it.notes}</p>}
      </div>
      <button className="iconbtn sm" aria-label={"Move " + it.title} onClick={onMove}><Icon n="arrow" size={16} tone={false} /></button>
    </div>
  );
}

/** A title you can fix that shows all of it (Dec 11: "can we have them wrap?"): it grows with its words; Enter finishes. */
function WrapField({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } };
  useLayoutEffect(fit, [value]);
  useEffect(() => { window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit); }, []);
  return (
    <textarea ref={ref} className="d-in" rows={1} value={value} aria-label={label} enterKeyHint="done"
      onChange={(e) => onChange(e.target.value.replace(/\s*\n+\s*/g, " "))}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
}

/** The full-screen Brain dump (＋ → Dump, Head → Dump). */
export function DumpFlow() {
  const d = useDump(() => closeOverlay(), true);
  const sorting = d.items !== null;
  useEffect(() => { if (sortOnNextOpen && d.text.trim()) { sortOnNextOpen = false; void d.sort(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const foot = sorting
    ? <><button className="btn quiet" onClick={d.back}><I n="chevL" /> Back</button><span className="grow" />
        <button className="btn primary" disabled={!d.kept.length} onClick={() => void once("dump-put", d.putAway)}><I n="tick" /> Put away {d.kept.length || ""}</button></>
    : <>{d.shown && <button className="btn quiet" onClick={() => d.type("")}>Clear</button>}<span className="grow" />
        <SortButton d={d} /></>;
  return (
    <FlowShell title="Brain dump" onBack={sorting ? d.back : null} foot={foot}
      onClose={sorting && d.kept.length ? () => void once("dump-put", () => d.putAway(true)) : undefined}>
      {sorting ? <SortStep d={d} /> : <WriteStep d={d} />}
    </FlowShell>
  );
}

/** Inside Shutdown, Weekly review and the Morning: the same dump, without its own screen.
    planToday (the Morning): what he says is for today, unless he says another day. "Your day" comes next, with all of it on it. */
export function DumpInline(props: { onDone?: (ids: string[]) => void; planToday?: boolean }) {
  const d = useDump(props.onDone, props.planToday);
  const sorting = d.items !== null;
  return (
    <div className={"qa" + (sorting ? " sorted" : "")}>
      {sorting ? <SortStep d={d} /> : <WriteStep d={d} bare />}
      {/* Nothing written: the flow's own "Nothing more". Something written: Sort. Sorted: Put away. One button, one place. */}
      {(sorting || !!d.text.trim() || d.dict.on) && (
        <FlowFoot>
          {sorting && <button className="btn quiet" onClick={d.back}><I n="chevL" /> Back</button>}
          <span className="grow" />
          {sorting
            ? <button className="btn primary" disabled={!d.kept.length} onClick={() => void once("dump-put", d.putAway)}><I n="tick" /> Put away {d.kept.length || ""}</button>
            : <SortButton d={d} />}
        </FlowFoot>
      )}
    </div>
  );
}
