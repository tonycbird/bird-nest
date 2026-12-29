/* Coming up (Dec 29, his pick #1): everything with a day on it for the next 30 days, soonest first. One quiet line on
   Today when something speaks up; this list behind it. Done stops every warning; "Pick a day" gives it a day of its own. */
import { useMemo, useState } from "react";
import { aheadList, dayName, dueSaid, dueWords, gotIt, inDays, promise, speaking, type Ahead } from "../lib/headsup";
import { FIRST_DATES, FIRST_KEY, firstDone, useAhead } from "../lib/ahead";
import { useSetting } from "../lib/settings";
import { addDays, shortTime, today as todayKey } from "../lib/time";
import { WEEKDAY, dowOf } from "../lib/week";
import * as H from "../head/store";
import { parseQuick } from "../head/ranges";
import { closeOverlay, go, goTab, openOverlay, openTask } from "../head/useHead";
import { openBills } from "./Bills";
import { toast } from "../lib/toast";
import { I, Icon, type IconName } from "../ui/Icon";
import { Layer } from "../ui/Layer";

const ICON: Record<Ahead["kind"], IconName> = { task: "flag", project: "project", date: "gift", bill: "bill", plan: "calendar" };
const openToday = (x: Ahead) => !!x.live?.opens;

/* ---------- Today ---------- */
export function HeadsLine({ today }: { today: string }) {
  const f = useAhead(today, 0);
  const up = useMemo(() => (f ? speaking(aheadList({ ...f, bills: [], events: [], dates: [] })) : []), [f]);
  const x = up[0];
  if (!x) return null;
  const more = up.length - 1, when = openToday(x) ? "open now" : x.days < 0 ? dueWords(x.day, today) : x.days === 0 ? "due today" : inDays(x.days);
  return (
    <button className="nx nx-strip hu-line" onClick={() => openOverlay("ahead")} aria-label={`Heads up: ${x.title}, ${openToday(x) ? `open now, until ${dayName(x.day, today)}` : dueWords(x.day, today)}${more ? `, and ${more} more` : ""}. Open Coming up`}>
      <span className="nx-l">{x.days < 0 ? "Late" : x.days === 0 ? "Today" : "Soon"}</span><span className="nx-t" />
      <span className="nx-ic"><Icon n={ICON[x.kind]} size={16} /></span>
      <span className="hu-t"><b>{x.title}</b><small>{when}{more ? ` · ${more} more` : ""}</small></span><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}
/** The Morning's page: three at most, then how many more. */
export function HeadsRows({ today }: { today: string }) {
  const f = useAhead(today, 0);
  const up = useMemo(() => (f ? speaking(aheadList({ ...f, bills: [], events: [], dates: [] })) : []), [f]);
  if (!up.length) return null;
  return (
    <>
      {up.slice(0, 3).map((x) => <div key={x.key} className="mo-need mo-date-up"><Icon n={ICON[x.kind]} size={16} /> <span className="grow">{x.title}<small className="hu-sub">{openToday(x) ? `Open now, until ${dayName(x.day, today)}` : `${cap(dueWords(x.day, today))}${x.days > 1 ? `, ${x.days} days away` : ""}`}</small></span></div>)}
      {up.length > 3 && <p className="quiet mo-note">and {up.length - 3} more in Coming up</p>}
    </>
  );
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- the list ---------- */
function subOf(x: Ahead, today: string): string {
  const day = `${WEEKDAY[dowOf(x.day)].slice(0, 3)}, ${dayName(x.day, today)}`;
  if (x.opens) return `Opens ${dayName(x.opens, today)}, closes ${dayName(x.due ?? x.day, today)}`;
  if (openToday(x)) return `Open now, until ${dayName(x.day, today)}`;
  if (x.kind === "bill") return `Bill, ${x.sub} · ${x.days < 7 ? WEEKDAY[dowOf(x.day)] : day}`;
  if (x.kind === "plan") return [x.start ? `${day} at ${shortTime(x.start)}` : day, x.sub].filter(Boolean).join(" · ");
  if (x.kind === "date") return [day, x.sub].filter(Boolean).join(" · ");
  return `${cap(dueWords(x.day, today))}${x.picked ? ` · you picked ${dayName(x.picked, today)}` : ""}`;
}

function Row({ x, today, open, onTap }: { x: Ahead; today: string; open: boolean; onTap: () => void }) {
  const [pick, setPick] = useState(false);
  const done = async () => toast("Done. No more warnings.", await H.completeTask(x.id));
  const on = async (day: string) => { setPick(false); const u = await H.updateTask(x.id, { when: day }, { history: "picked a day" }); toast(day > x.day ? `That's after it's ${x.days < 0 ? "was due" : "due"}. Set for ${dayName(day, today)}.` : `Set for ${day === today ? "today" : `${WEEKDAY[dowOf(day)]}, ${dayName(day, today)}`}`, u); };
  const prep = async () => {
    const due = x.days <= 1 ? x.day : addDays(x.day, -1), t = await H.createTask({ title: `Get ready for ${x.title}`, due });
    toast(`On your list, ${dueWords(due, today)}`, async () => { await H.deleteTask(t.id); });
  };
  const n = Math.abs(x.days);
  return (
    <div className={"hu-row" + (open ? " on" : "")}>
      <button className="hu-main" aria-expanded={open} onClick={onTap}>
        <span className={"hu-d" + (x.days < 0 ? " late" : "")}>{x.days === 0 ? <b className="w">Today</b> : <><b>{n}</b><small>{x.days < 0 ? "late" : n === 1 ? "day" : "days"}</small></>}</span>
        <span className="grow"><b className="hu-n">{x.title}</b><small>{subOf(x, today)}</small></span>
        <Icon n={ICON[x.kind]} size={16} tone={false} />
      </button>
      {open && (
        <div className="hu-acts">
          {x.kind === "task" && <>
            <button className="chip on" onClick={() => void done()}>Done</button>
            <button className="chip" aria-expanded={pick} onClick={() => setPick(!pick)}>Pick a day</button>
            {x.live && x.live.step > 0 ? <button className="chip" onClick={async () => toast(x.days > 1 ? "I'll say so again closer to it." : "Got it.", await gotIt(x.id, x.live!.key))}>Got it</button>
              : x.days < 0 ? <button className="chip" onClick={async () => toast("Dropped", await H.deleteTask(x.id))}>Drop it</button> : null}
            <button className="chip" onClick={() => { closeOverlay(); openTask(x.id); }}>Details</button>
          </>}
          {x.kind === "project" && <><button className="chip on" onClick={() => { closeOverlay(); goTab("head"); go("project", x.id); }}>Open it</button>{x.live && x.live.step > 0 && <button className="chip" onClick={async () => toast("I'll say so again closer to it.", await gotIt(x.id, x.live!.key))}>Got it</button>}</>}
          {x.kind === "bill" && <button className="chip on" onClick={() => { closeOverlay(); goTab("today"); openBills(); }}>Open bills</button>}
          {x.kind === "date" && <button className="chip on" onClick={() => openOverlay("remembered")}>Open it</button>}
          {x.kind === "plan" && <button className="chip on" onClick={() => void prep()}>Remind me to get ready</button>}
          {pick && (
            <div className="hu-pick">
              {[0, 1, 2, 3, 4, 5].map((i) => addDays(today, i)).filter((d) => x.days < 0 || d <= x.day).slice(0, 6).map((d, i) => <button key={d} className="chip" onClick={() => void on(d)}>{i === 0 ? "Today" : i === 1 ? "Tomorrow" : WEEKDAY[dowOf(d)]}</button>)}
              <label className="hu-date"><span>Another day</span><input type="date" className="field sm" min={today} aria-label="Another day" onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value >= today) void on(e.target.value); }} /></label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Six dates worth having: tick the ones he wants. Asked once. */
function FirstDates({ today }: { today: string }) {
  const [on, setOn] = useState<Set<string>>(new Set());
  const list = FIRST_DATES.filter((d) => d.due > today);
  if (!list.length) return null;
  const add = async () => {
    const made: string[] = [];
    for (const d of list) if (on.has(d.key)) made.push((await H.createTask({ title: d.title, due: d.due, opens: d.opens ?? null, notes: d.notes })).id);
    await firstDone();
    toast(`${made.length} added`, async () => { for (const id of made) await H.deleteTask(id); });
  };
  return (
    <section className="hu-first" aria-label="Dates worth having">
      <h3>Want any of these?</h3>
      <p className="quiet">Tag draws and taxes. Tick yours, and Perch watches the days.</p>
      {list.map((d) => (
        <button key={d.key} role="checkbox" aria-checked={on.has(d.key)} className={"hu-tick" + (on.has(d.key) ? " on" : "")} onClick={() => setOn((s) => { const n = new Set(s); if (n.has(d.key)) n.delete(d.key); else n.add(d.key); return n; })}>
          <span className="cl-c">{on.has(d.key) && <Icon n="tick" size={14} tone={false} />}</span>
          <span className="grow">{d.title}<small>{d.opens ? `${dayName(d.opens, today)} to ${dayName(d.due, today)}` : `By ${dayName(d.due, today)}`}{d.why ? ` · ${d.why}` : ""}</small></span>
        </button>
      ))}
      <div className="sheet-actions"><button className="btn" onClick={() => void firstDone()}>No thanks</button><button className="btn primary" disabled={!on.size} onClick={() => void add()}>{on.size ? `Add ${on.size}` : "Add"}</button></div>
    </section>
  );
}

export function AheadSheet() {
  const today = todayKey(), f = useAhead(today, 30);
  const [tap, setTap] = useState<string | null | undefined>(undefined), [far, setFar] = useState(false), [text, setText] = useState("");
  const first = useSetting<string>(FIRST_KEY, "");
  const all = useMemo(() => (f ? aheadList(f, today, addDays(today, 30)) : []), [f, today]);
  const later = useMemo(() => { const near = new Set(all.map((x) => x.key)); return f ? aheadList({ ...f, bills: [], events: [] }, addDays(today, 31), addDays(today, 400)).filter((x) => x.days > 30 && !near.has(x.key)) : []; }, [f, today, all]);
  const lead = all.find((x) => x.live)?.key ?? null, openKey = tap === undefined ? lead : tap;
  const add = async () => {
    const t = text.trim(); if (!t) return;
    const s = dueSaid(t, today), p = s ? null : parseQuick(t.replace(/\b(?:by|before)\s+(?=\S+(?:\s+\d|$))/i, "due "), { today, weekStart: 1, projects: [], areas: [], contexts: [] }), due = s?.due ?? (p?.fields.due as string | undefined) ?? (p?.fields.when as string | undefined);
    const title = s?.title ?? p?.title ?? "";
    if (!due || !title) { toast("Add its day too: “truck tabs expire March 31”"); return; }
    const made = await H.createTask({ title: cap(title), due, opens: s?.opens ?? null }); setText("");
    toast(`${cap(title)}, ${dueWords(due, today)}. ${promise(due, s?.opens && s.opens > today ? s.opens : today)}`.trim(), async () => { await H.deleteTask(made.id); });
  };
  const groups: [string, Ahead[]][] = [["Past due", all.filter((x) => x.days < 0)], ["This week", all.filter((x) => x.days >= 0 && x.days <= 6)], ["Next week", all.filter((x) => x.days > 6 && x.days <= 13)], ["Later", all.filter((x) => x.days > 13)]];
  const rows = (xs: Ahead[]) => <div className="hu-list">{xs.map((x) => <Row key={x.key} x={x} today={today} open={openKey === x.key} onTap={() => setTap(openKey === x.key ? null : x.key)} />)}</div>;
  if (!f) return null;
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall ahead" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Coming up">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Coming up</h2>
        <p className="lede">{all.length ? "The next 30 days." : "Nothing in the next 30 days. Enjoy it."}</p>
        <form className="row mo-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input className="field" placeholder="Truck tabs expire March 31" aria-label="Add something with a day" value={text} enterKeyHint="done" onChange={(e) => setText(e.target.value)} />
          <button className="btn" type="submit" aria-label="Add it" disabled={!text.trim()}><I n="plus" /></button>
        </form>
        {groups.filter(([, xs]) => xs.length).map(([g, xs]) => <section key={g}><div className="lbl hu-lbl">{g}</div>{rows(xs)}</section>)}
        {later.length > 0 && <>
          <button className="kv mtx hu-far" aria-expanded={far} onClick={() => setFar(!far)}><span>Further out <span className="muted">· {later.length}</span></span><I n={far ? "chevU" : "chevD"} /></button>
          {far && rows(later)}
        </>}
        {first !== "done" && <FirstDates today={today} />}
      </div>
    </div></Layer>
  );
}
