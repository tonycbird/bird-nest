import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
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
import { putTaskOnRiver } from "../river-bridge";
import { openMenu } from "./actions";
import { useDictation } from "./ramble";
import { I, Icon, type IconName } from "../../ui/Icon";
import { colorFor, taskIcon, blockLook } from "../../ui/colors";
import { useLiveQuery } from "dexie-react-hooks";
import { loadDay, type RiverBlock } from "../../lib/river";
import { minutes, nowHHMM, shortTime } from "../../lib/time";
import { moveSlot, slotTasks, WAITS, type Slotted } from "../../lib/slots";
import { endOf } from "../../lib/coach";
import { groceryOn } from "../../lib/focus";
import { smartPlan, type SortedBy } from "../../lib/ai-sort";
import { addPlan } from "../../lib/adds";
import { isPlanTitle, whoOf } from "../../lib/plan-words";

/* Brain dump: get everything out of your head in one place, then let Perch separate it.
   1) Write or talk, run-on is fine.  2) Perch splits it into things and sorts each one:
   today, a date, no date yet, shopping, someday, or just a thought.  3) Fix anything, put it all away.
   4) (＋ → Dump, Nov 19) Today's things get a time: work things their own slots inside Work, around meetings;
      calls wait for the drive, home things for free time. "Your day" shows it; move any with a tap. */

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
  { d: "today", label: "Today", icon: "today", color: "var(--accent)" },
  { d: "date", label: "Coming up", icon: "calendar", color: "var(--c-stretch)" },
  { d: "later", label: "No date yet", icon: "inbox", color: "var(--c-head)" },
  { d: "shop", label: "Shopping", icon: "groceries", color: "var(--c-home)" },
  { d: "someday", label: "Someday", icon: "sleep", color: "var(--c-rest)" },
  { d: "fact", label: "Perch remembers", icon: "idea", color: "var(--c-head)" },
  { d: "thought", label: "Thoughts", icon: "talk", color: "var(--c-cal)" },
];

function useDump(onDone?: (ids: string[]) => void, planToday = false) {
  const { data } = useHeadData();
  const s = useHeadSettings();
  const [text, setText] = useState(loadDraft);
  const [items, setItems] = useState<DumpItem[] | null>(null);
  const [projects, setProjects] = useState<DumpProject[]>([]);
  const [planned, setPlanned] = useState<(Slotted & { ids: string[] }) | null>(null);
  const planning = useRef(false);
  const later = useDeferredValue(text);
  useEffect(() => { saveDraft(text); }, [text]);
  const found = useMemo(() => (later.trim() ? sortDump(later, data, s).length : 0), [later, data, s]);
  // What Talk heard goes into the draft itself (and the phone's storage) right away, so closing the screen mid-sentence keeps it.
  const dict = useDictation((said) => { const x = loadDraft(); const v = (x && !/\s$/.test(x) ? x + " " : x) + said; saveDraft(v); setText(v); });
  const kept = (items ?? []).filter((i) => i.keep);

  // Dec 11: AI reads the dump first (lib/ai-sort.ts); the phone's own sorter is always underneath.
  const [busy, setBusy] = useState(false);
  const [by, setBy] = useState<SortedBy | null>(null);
  // Before noon, a dump is for today: things with no day said land in Today (move any with the arrow).
  const sort = async () => {
    if (busy) return;
    dict.stop();
    setBusy(true);
    const { plan, by: who } = await smartPlan(text, data, s).catch(() => ({ plan: planDump(text, data, s), by: "phone" as const }));
    setBusy(false);
    const morning = planToday && new Date().getHours() < 12;
    // A plan with a day and a time ("coffee with Marty Friday 3:30") goes on his calendar (Dec 11).
    const sorted = plan.items.map((i) => ((i.dest === "today" || i.dest === "date") && i.when && i.time && !i.projectId && !i.newProject && isPlanTitle(i.title) ? { ...i, dest: "event" as const } : i));
    setItems(morning ? sorted.map((i) => (i.dest === "later" && !i.when && !i.projectId && !i.newProject ? moveItem(i, "today") : i)) : sorted);
    setProjects(plan.projects);
    setBy(who);
  };
  const update = (id: string, patch: Partial<DumpItem> | ((it: DumpItem) => DumpItem)) =>
    setItems((xs) => (xs ?? []).map((x) => (x.id === id ? (typeof patch === "function" ? patch(x) : { ...x, ...patch }) : x)));
  const updateProject = (key: string, patch: Partial<DumpProject>) => setProjects((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const back = () => { setItems(null); setProjects([]); };

  async function putAway(closing = false) {
    const ids: string[] = [];
    const made: string[] = [];
    const river: (() => Promise<void>)[] = [];
    const plans: (() => Promise<void>)[] = []; // onto his Google Calendar
    const plans2: (() => Promise<void>)[] = []; // facts Perch keeps
    const groc = groceryOn() ? C.areaList(data).find((a) => a.listMode === "groceries") : undefined; // groceries wait (Dec 9): "Buy milk" tasks
    const today = C.today();
    // New projects first, so their steps can go in, in the order they were said.
    const projectIds = new Map<string, string>();
    for (const pr of projects) {
      if (!pr.on || !kept.some((i) => i.newProject === pr.key)) continue;
      const id = await H.createProject({ name: pr.name.trim() || "New project", areaId: pr.areaId, outcome: pr.outcome ?? "", deadline: pr.deadline, status: "active" });
      projectIds.set(pr.key, id);
      made.push(id);
    }
    const into: Record<string, number> = {};
    const loose: string[] = []; // today, no time: these get a time below
    let order = Date.now();
    for (const it of kept) {
      if (it.dest === "thought") continue;
      if (it.dest === "fact") { const { remember } = await import("../../lib/remember"); plans2.push((await remember(it.title, today)).undo); continue; }
      if (it.dest === "event" && it.when && it.time) {
        const end = Math.min(minutes(it.time) + (it.est ?? 60), 23 * 60 + 59);
        const p = { title: it.title, day: it.when, start: it.time, end: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`, place: null, who: whoOf(it.title) };
        const { add, undo } = await addPlan(p);
        plans.push(undo);
        // It landed on family, his morning or his day off: Talk says so, with another time a tap away (Dec 29).
        const G = await import("../../lib/guard"), over = await G.guardFor(p).catch(() => null);
        if (over) (await import("../../lib/talk")).tell(`${p.title} is ${G.overWords(over)}. Keep it?`, [{ label: "Find another time", act: "retime", arg: add.id }, { label: "Keep both", act: "keepboth" }]);
        continue;
      }
      if (it.dest === "shop") {
        const t = groc ? await H.addGrocery(it.title, groc.id) : await H.createTask({ title: "Buy " + it.title.toLowerCase(), when: it.when });
        if (t) ids.push(t.id);
        continue;
      }
      const projectId = (it.newProject && projectIds.get(it.newProject)) || (it.newProject ? null : it.projectId);
      const when = it.dest === "today" ? today : it.dest === "date" ? it.when : null;
      const t = await H.createTask({
        title: it.title, notes: it.notes ?? "", when, due: it.dest === "someday" ? null : it.due, time: it.time, tod: (it.tod ?? null) as never,
        est: it.est, contexts: it.contexts, repeat: it.repeat ?? null, areaId: it.areaId, projectId, someday: it.dest === "someday", order: order++,
      });
      ids.push(t.id);
      if (projectId) { const name = projectId && (data.projects.get(projectId)?.name ?? projects.find((x) => projectIds.get(x.key) === projectId)?.name); if (name) into[name] = (into[name] ?? 0) + 1; }
      // A time today puts it on the River now (later days get there on their own).
      if (it.time && when === today) river.push(await putTaskOnRiver(t.id, today));
      else if (when === today) loose.push(t.id);
    }
    const thoughts = kept.filter((i) => i.dest === "thought");
    if (thoughts.length) {
      const t = await H.createTask({ title: `Thoughts · ${C.relLabel(C.today())}`, notes: thoughts.map((x) => "- " + x.title).join("\n"), someday: true });
      ids.push(t.id);
    }
    const where = Object.entries(into).sort((x, y) => y[1] - x[1]).map(([n, c]) => `${c} to ${n}`);
    const todayN = kept.filter((i) => i.dest === "today").length;
    const parts = [...(plans.length ? [`${plans.length} on your calendar`] : []), ...(plans2.length ? [`${plans2.length} remembered`] : []), ...where, ...(todayN ? [`${todayN} today`] : [])].slice(0, 2);
    const undoAll = async () => {
      for (const u of plans) await u();
      for (const u of plans2) await u();
      for (const u of river) await u();
      for (const id of ids) await H.deleteTask(id);
      for (const id of made) await H.deleteProject(id);
    };
    saveDraft("");
    setText("");
    back();
    if (planToday && loose.length && !closing) {
      const names = (t: { areaId: string | null; projectId: string | null }) => ({ area: (t.areaId && data.areas.get(t.areaId)?.name) || "", project: (t.projectId && data.projects.get(t.projectId)?.name) || "" });
      const r = await slotTasks(loose, today, minutes(nowHHMM()), names);
      const bits = [r.placed.length ? `${r.placed.length} on your day` : "", r.over.length ? `${r.over.length} to tomorrow` : ""].filter(Boolean);
      toast(`✓ ${kept.length} put away${bits.length ? " · " + bits.join(" · ") : ""}`, async () => {
        if (planning.current) { planning.current = false; setPlanned(null); onDone?.([]); } // still on "Your day": close it
        await r.undo(); await undoAll();
      });
      planning.current = true;
      setPlanned({ ...r, ids });
      return;
    }
    if (closing && planToday && loose.length) {
      // Leaving without "Put away": still save everything, and still give today's things their times.
      const names = (t: { areaId: string | null; projectId: string | null }) => ({ area: (t.areaId && data.areas.get(t.areaId)?.name) || "", project: (t.projectId && data.projects.get(t.projectId)?.name) || "" });
      const r = await slotTasks(loose, today, minutes(nowHHMM()), names);
      toast(`✓ Saved ${kept.length}${r.placed.length ? ` · ${r.placed.length} on your day` : ""}`, async () => { await r.undo(); await undoAll(); });
      onDone?.(ids);
      return;
    }
    const where2 = parts.length ? " · " + parts.join(" · ") : "";
    toast(closing ? `✓ Saved ${kept.length}${where2}` : `✓ ${kept.length} put away${where2}`, undoAll);
    onDone?.(ids);
  }
  const done = () => { const ids = planned?.ids ?? []; planning.current = false; setPlanned(null); onDone?.(ids); };
  return { text, setText, items, setItems, projects, updateProject, back, found, kept, sort, update, putAway, dict, planned, done, busy, by };
}
type Dump = ReturnType<typeof useDump>;

/** Sort: AI reads it first, which takes a few seconds. */
function SortButton({ d }: { d: Dump }) {
  return d.busy
    ? <button className="btn primary" disabled aria-busy="true">Sorting…</button>
    : <button className="btn primary" disabled={!d.found} onClick={() => void d.sort()}>Sort{d.found ? ` ${d.found}` : ""} <I n="chevR" /></button>;
}

function WriteStep({ d, bare }: { d: Dump; bare?: boolean }) {
  return (
    <>
      {!bare && <><h2>Empty your head</h2><p className="lede">Type or talk, run-on is fine. Perch sorts it.</p></>}
      <textarea className="dump" autoFocus aria-label="Brain dump" value={d.text} onChange={(e) => d.setText(e.target.value)}
        placeholder={"for the smith job pick up trim tomorrow then install it thursday, call dave about the quote because he wasn't sure on paint, out of milk and diapers, greek reading due friday…"} />
      {d.dict.interim && <p className="quiet" style={{ marginTop: 6 }}>{d.dict.interim}…</p>}
      <div className="dump-tools">
        {d.dict.supported
          ? <button className={"btn sm" + (d.dict.on ? " rec" : "")} onClick={d.dict.on ? d.dict.stop : d.dict.start}><I n="mic" /> {d.dict.on ? "Stop" : "Talk"}</button>
          : <span className="quiet">Tip: the mic on your keyboard works here.</span>}
        <span className="grow" />
        {d.found > 0 && <span className="pill">{d.found} found</span>}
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
      { text: "Something to remember", icon: "idea", run: () => go("fact") },
      { text: "Just a thought", icon: "talk", run: () => go("thought") },
    ] as never);
  }
  if (!items.length) return <><h2>Nothing to sort</h2><p className="lede">Go back and write a little more.</p></>;

  // Projects first (the ones this dump would make, then ones you have), then everything else by when.
  const offered = d.projects.filter((pr) => items.some((i) => i.newProject === pr.key));
  const liveNew = new Set(offered.filter((p) => p.on).map((p) => p.key));
  const inNew = (i: DumpItem) => !!i.newProject && liveNew.has(i.newProject);
  const existing = [...new Set(items.filter((i) => !inNew(i) && i.projectId && i.dest !== "shop" && i.dest !== "thought").map((i) => i.projectId!))]
    .map((id) => data.projects.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const loose = items.filter((i) => !inNew(i) && !(i.projectId && i.dest !== "shop" && i.dest !== "thought" && data.projects.get(i.projectId)));
  const row = (it: DumpItem, grouped: boolean) => <Row key={it.id} it={it} data={data} grouped={grouped} onChange={(p) => d.update(it.id, p)} onMove={() => void move(it)} />;

  return (
    <>
      <h2>{d.kept.length} {d.kept.length === 1 ? "thing" : "things"}</h2>
      <p className="lede">{d.by === "ai" ? "Sorted by AI · " : ""}Tap to fix · <I n="arrow" /> to move · uncheck to skip</p>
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

function Row({ it, data, grouped, onChange, onMove }: { it: DumpItem; data: ReturnType<typeof useHeadData>["data"]; grouped: boolean; onChange: (p: Partial<DumpItem>) => void; onMove: () => void }) {
  const home = it.projectId ? data.projects.get(it.projectId) : null;
  const area = it.areaId ? data.areas.get(it.areaId) : null;
  const icon: IconName = it.dest === "shop" ? "groceries" : it.dest === "thought" ? "talk" : it.dest === "fact" ? "idea" : taskIcon(it.title, area?.icon);
  const meta: ReactNode[] = [];
  if (it.when && (it.dest === "date" || it.dest === "event" || it.dest === "shop" || (grouped && it.dest !== "today"))) meta.push(<span key="w"><I n="calendar" /> {C.relLabel(it.when)}</span>);
  if (grouped && it.dest === "today") meta.push(<span key="w"><I n="today" /> Today</span>);
  if (it.time) meta.push(<span key="t"><I n="later" /> {C.fmtTime(it.time)}</span>);
  else if (it.tod) meta.push(<span key="t">{it.tod}</span>);
  if (it.due) meta.push(<span key="d"><I n="flag" /> {C.relLabel(it.due)}</span>);
  if (it.repeat) meta.push(<span key="r"><I n="refresh" /> {C.describeRule(it.repeat)}</span>);
  if (it.est) meta.push(<span key="e"><I n="timer" /> {C.fmtMinutes(it.est)}</span>);
  if (grouped && it.dest === "someday") meta.push(<span key="s"><I n="sleep" /> Someday</span>);
  if (!grouped && home) meta.push(<span key="p"><I n="project" /> {home.name}</span>);
  else if (!grouped && area && it.dest !== "shop" && it.dest !== "thought") meta.push(<span key="a">{area.name}</span>);
  if (it.notes) meta.push(<span key="n" title={it.notes}><I n="doc" /> note</span>);
  if (it.dupOf) meta.unshift(<span key="dup"><I n="check" /> On your list</span>);
  return (
    <div className={"task drow" + (it.keep ? "" : " off")}>
      <Check on={it.keep} onToggle={(v) => onChange({ keep: v })} label={it.keep ? "Leave out" : "Keep"} />
      <span className="d-ic" style={{ ["--k" as string]: colorFor(icon, "head") } as CSSProperties}><Icon n={icon} size={15} /></span>
      <div className="t-body">
        <WrapField value={it.title} label="Name" onChange={(title) => onChange({ title })} />
        {meta.length > 0 && <div className="t-meta">{meta}</div>}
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

/** After putting away: today with its new times. Tap ↑ ↓ to swap, ⋯ for tomorrow or no time. */
function PlanStep({ p }: { p: Slotted }) {
  const { data } = useHeadData();
  const day = C.today() as string;
  const blocks = useLiveQuery(() => loadDay(day), [day], [] as RiverBlock[]);
  const mine = new Set(p.placed.map((x) => x.block));
  const now = minutes(nowHHMM());
  const ahead = blocks.filter((b) => b.status !== "skipped" && (mine.has(b.id) || endOf(b) > now));
  const first = blocks.filter((b) => mine.has(b.id)).map((b) => b.start).sort()[0];
  const shown = first ? ahead.filter((b) => b.start >= first || endOf(b) > minutes(first)) : ahead;
  async function more(b: RiverBlock) {
    await openMenu(b.title, [
      { text: "Tomorrow", icon: "arrow", run: async () => toast("↪ Tomorrow", await moveSlot(b.id, "tomorrow")) },
      { text: "No time · whenever it fits", icon: "inbox", run: async () => toast("Off the clock", await moveSlot(b.id, "untime")) },
    ] as never);
  }
  const title = (id: string) => data.tasks.get(id)?.title ?? "";
  return (
    <>
      <h2>Your day</h2>
      <p className="lede">{p.placed.length ? `${p.placed.length} got a time.` : "Nothing needed a time."}{p.over.length ? ` ${p.over.length} moved to tomorrow.` : ""}</p>
      <div className="plan">
        {shown.map((b) => {
          const look = blockLook(b);
          const isNew = mine.has(b.id);
          return (
            <div key={b.id} className={"pl-row" + (isNew ? " new" : "")} style={{ ["--k" as string]: look.color } as CSSProperties}>
              <span className="pl-t">{shortTime(b.start)}</span>
              <span className="pl-ic"><Icon n={look.icon} size={15} /></span>
              <span className="pl-name">{b.title}</span>
              {isNew && <span className="pl-acts">
                <button className="iconbtn sm" aria-label={`Earlier: ${b.title}`} onClick={async () => toast("↑ Earlier", await moveSlot(b.id, "earlier"))}><Icon n="chevU" size={16} tone={false} /></button>
                <button className="iconbtn sm" aria-label={`Later: ${b.title}`} onClick={async () => toast("↓ Later", await moveSlot(b.id, "later"))}><Icon n="chevD" size={16} tone={false} /></button>
                <button className="iconbtn sm" aria-label={`More for ${b.title}`} onClick={() => void more(b)}><Icon n="more" size={16} tone={false} /></button>
              </span>}
            </div>
          );
        })}
      </div>
      {p.waiting.length > 0 && (
        <section className="hsec dsec">
          <div className="sec-head">Waiting for their place · {p.waiting.length}</div>
          {p.waiting.map((w) => <div key={w.id} className="pl-row"><span className="pl-ic" style={{ ["--k" as string]: colorFor(taskIcon(title(w.id)), "head") } as CSSProperties}><Icon n={taskIcon(title(w.id))} size={15} /></span><span className="pl-name">{title(w.id)}</span><span className="pl-where">{WAITS[w.lane]}</span></div>)}
        </section>
      )}
      {p.over.length > 0 && (
        <section className="hsec dsec">
          <div className="sec-head">Tomorrow · {p.over.length}</div>
          {p.over.map((id) => <div key={id} className="pl-row"><span className="pl-ic" style={{ ["--k" as string]: "var(--c-rest)" } as CSSProperties}><Icon n="morning" size={15} /></span><span className="pl-name">{title(id)}</span></div>)}
        </section>
      )}
    </>
  );
}

/** The full-screen Brain dump (＋ → Dump, Head → Dump). */
export function DumpFlow() {
  const d = useDump(() => closeOverlay(), true);
  const sorting = d.items !== null;
  useEffect(() => { if (sortOnNextOpen && d.text.trim()) { sortOnNextOpen = false; void d.sort(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (d.planned) {
    return (
      <FlowShell title="Brain dump" foot={<><span className="grow" /><button className="btn primary" onClick={d.done}><I n="tick" /> Looks good</button></>}>
        <PlanStep p={d.planned} />
      </FlowShell>
    );
  }
  const foot = sorting
    ? <><button className="btn quiet" onClick={d.back}><I n="chevL" /> Back</button><span className="grow" />
        <button className="btn primary" disabled={!d.kept.length} onClick={() => void once("dump-put", d.putAway)}><I n="tick" /> Put away {d.kept.length || ""}</button></>
    : <>{d.text && <button className="btn quiet" onClick={() => d.setText("")}>Clear</button>}<span className="grow" />
        <SortButton d={d} /></>;
  return (
    <FlowShell title="Brain dump" onBack={sorting ? d.back : null} foot={foot}
      onClose={sorting && d.kept.length ? () => void once("dump-put", () => d.putAway(true)) : undefined}>
      {sorting ? <SortStep d={d} /> : <WriteStep d={d} />}
    </FlowShell>
  );
}

/** Inside Shutdown, Weekly review and the Morning: the same dump, without its own screen.
    planToday (the Morning, Dec 12): today's things get their times, as from the ＋ dump, and "Your day" shows them. */
export function DumpInline(props: { onDone?: (ids: string[]) => void; planToday?: boolean }) {
  const d = useDump(props.onDone, props.planToday);
  const sorting = d.items !== null;
  if (d.planned) {
    return (
      <div className="qa">
        <PlanStep p={d.planned} />
        <FlowFoot><span className="grow" /><button className="btn primary" onClick={d.done}><I n="tick" /> Looks good</button></FlowFoot>
      </div>
    );
  }
  return (
    <div className="qa">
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
