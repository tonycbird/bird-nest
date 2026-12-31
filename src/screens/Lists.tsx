/* Shift checklists (Dec 26, X2): run one (big rows, a tap each), see them all, make or change one. Changing is one box,
   a step on each line: the fastest way to fix a list on a phone. On Today a list shows while it's its time. */
import { Tap } from "../ui/Tap";
import { TimeField } from "../ui/DayPicker";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { DAY1, dueLists, isDone, listStore, startOver, STARTERS, stepsFrom, tickStep, ticked, useLists, whenFrom, whenWords, type CheckList, type NewList } from "../lib/lists";
import { newId } from "../lib/items";
import { today as todayKey, keyLabel } from "../lib/time";
import { db } from "../lib/db";
import { toast } from "../lib/toast";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { closeOverlay, nav, openOverlay } from "../head/useHead";
import { Layer } from "../ui/Layer";
import { I, Icon } from "../ui/Icon";

const k = (c: string) => ({ ["--k" as string]: c }) as CSSProperties;
const count = (l: CheckList, day: string) => `${ticked(l, day).size} of ${l.steps.length}`;

/* ---------- one list, being done ---------- */
export function ListRun({ id }: { id: string }) {
  const day = todayKey();
  const l = useLiveQuery(() => listStore.get(id), [id], undefined as CheckList | null | undefined);
  if (l === undefined) return null;
  const on = l ? ticked(l, day) : new Set<string>();
  const all = !!l && isDone(l, day);
  const last = l?.log?.find((d) => d !== day);
  const tap = async (step: string) => { const r = await tickStep(id, step, day); if (r?.finished) toast(`${l!.name}: all done.`, r.undo); };
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall cl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={l?.name ?? "Checklist"}>
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        {!l ? <><h2>Checklist</h2><p className="lede">This one's been taken off.</p></> : (
          <>
            <h2>{l.name}</h2>
            <p className="lede">{all ? "All done." : `${count(l, day)} done`}{last ? ` · last time ${keyLabel(last).split(" · ")[1] ?? last}` : ""}</p>
            <div className="cl-bar" aria-hidden="true"><i style={{ width: `${l.steps.length ? Math.round((on.size / l.steps.length) * 100) : 0}%` }} /></div>
            <div className="cl-steps">
              {l.steps.map((s) => (
                <div key={s.id} className="cl-w"><button className={"cl-step" + (on.has(s.id) ? " on" : "")} aria-pressed={on.has(s.id)} onClick={() => void tap(s.id)}>
                  <span className="cl-c">{on.has(s.id) && <Icon n="tick" size={16} tone={false} />}</span><span className="grow">{s.text}</span>
                </button><Tap onTap={() => void tap(s.id)} /></div>
              ))}
            </div>
            {!l.steps.length && <p className="quiet">No steps yet. Tap Change to add some.</p>}
            <div className="sheet-actions">
              <button className="btn" onClick={() => void openSheet(ListEdit, { id })}><I n="edit" /> Change</button>
              {on.size > 0 && !all && <button className="btn" onClick={async () => toast("Started over", await startOver(id, day))}><I n="refresh" /> Start over</button>}
              {all && <button className="btn primary" onClick={closeOverlay}><I n="tick" /> Done</button>}
            </div>
          </>
        )}
      </div>
    </div></Layer>
  );
}

/* ---------- all of them ---------- */
export function ListsSheet() {
  const all = useLists();
  const day = todayKey();
  const start = (n?: NewList) => void openSheet(ListEdit, n ? { from: n } : {});
  const fresh = STARTERS.filter((s) => !all.some((l) => l.name.toLowerCase() === s.name.toLowerCase()));
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall cl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Checklists">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Checklists</h2>
        <p className="lede">{all.length ? "They come up when it's their time, and start fresh each time." : "The same steps, every time, off your mind. Start from one of these and make it yours."}</p>
        {all.length > 0 && (
          <div className="rm-list">
            {all.map((l) => (
              <button key={l.id} className="rm-row" onClick={() => openOverlay("list", { id: l.id })}>
                <span className="grow">{l.name}<small className="cl-when">{isDone(l, day) ? "Done today" : ticked(l, day).size ? `${count(l, day)} done` : whenWords(l)}</small></span>
                <Icon n="chevR" size={16} tone={false} />
              </button>
            ))}
          </div>
        )}
        {all.length < 3 && fresh.length > 0 && (
          <div className="cl-start">
            {all.length > 0 && <div className="lbl">Start from</div>}
            {fresh.map((s) => (
              <button key={s.name} className="cl-pick" onClick={() => start(s)}>
                <b>{s.name}</b><small>{s.steps.length} steps · {whenWords(s)}</small>
              </button>
            ))}
          </div>
        )}
        <div className="sheet-actions"><button className="btn primary" onClick={() => start()}><I n="plus" /> New checklist</button></div>
      </div>
    </div></Layer>
  );
}

/* ---------- make or change one ---------- */
export function ListEdit({ id, from, done }: SheetProps & { id?: string; from?: NewList }) {
  const got = useLiveQuery(async () => (id ? await listStore.get(id) : null), [id], undefined as CheckList | null | undefined);
  const [name, setName] = useState<string | null>(from?.name ?? null);
  const [text, setText] = useState<string | null>(from ? from.steps.join("\n") : null);
  const [days, setDays] = useState<number[] | null>(from?.days ?? null);
  const [at, setAt] = useState<string | null>(from?.at ?? null);
  const [buzz, setBuzz] = useState<boolean | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const l = got ?? null;
  const vName = name ?? l?.name ?? "", vText = text ?? l?.steps.map((s) => s.text).join("\n") ?? "";
  const guess = whenFrom(vName);
  const vDays = days ?? l?.days ?? guess.days, vAt = at ?? l?.at ?? guess.at, vBuzz = buzz ?? l?.buzz ?? true;
  useEffect(() => { const el = box.current; if (el) { el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight + 4, 340) + "px"; } }, [vText, got === undefined]);
  if (id && got === undefined) return null;
  const steps = stepsFrom(vText, l?.steps);
  const ok = !!vName.trim() && steps.length > 0;
  const time = /^\d{2}:\d{2}$/.test(vAt);
  const save = async () => {
    if (!ok) return;
    const x: CheckList = { ...(l ?? { id: newId(), made: Date.now() }), name: vName.trim(), steps, days: vAt === "ask" ? [] : vDays, at: vDays.length ? vAt : "ask", buzz: vBuzz } as CheckList;
    const undo = await listStore.save(x);
    done(undefined);
    toast(l ? "Saved" : `${x.name} is ready`, undo);
  };
  const pickDay = (d: number) => { const n = vDays.includes(d) ? vDays.filter((x) => x !== d) : [...vDays, d]; setDays(n); if (n.length && vAt === "ask") setAt("start"); };
  return (
    <>
      <h2>{l ? "Change checklist" : "New checklist"}</h2>
      <input className="field cl-name" placeholder="Name: Sunday open, Building rounds…" aria-label="Checklist name" value={vName} onChange={(e) => setName(e.target.value)} />
      <div className="lbl">Steps, one on each line</div>
      <textarea ref={box} className="field cl-text" rows={5} aria-label="Steps, one on each line" placeholder={"Unlock the doors\nHeat on\nSalt the walks"} value={vText} onChange={(e) => setText(e.target.value)} />
      <div className="lbl">Comes up</div>
      <div className="cl-days" role="group" aria-label="Days">
        {DAY1.map((d, i) => <button key={i} className={"cl-d" + (vDays.includes(i) ? " on" : "")} aria-pressed={vDays.includes(i)} aria-label={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]} onClick={() => pickDay(i)}>{d}</button>)}
      </div>
      {vDays.length > 0 ? (
        <div className="chips cl-at">
          <button className={"chip" + (vAt === "start" ? " on" : "")} aria-pressed={vAt === "start"} onClick={() => setAt("start")}>Shift start</button>
          <button className={"chip" + (vAt === "end" ? " on" : "")} aria-pressed={vAt === "end"} onClick={() => setAt("end")}>Before shift ends</button>
          <button className={"chip" + (time ? " on" : "")} aria-pressed={time} onClick={() => setAt(time ? vAt : "08:00")}>At a time</button>
          {time && <TimeField label="Time" className="df-in" value={vAt} onPick={(t) => { if (t) setAt(t); }} />}
        </div>
      ) : <p className="quiet cl-hint">No days picked: open it whenever you need it.</p>}
      {vDays.length > 0 && <label className="kv cl-buzz"><span><I n="bell" /> Buzz when it comes up</span><input type="checkbox" checked={vBuzz} onChange={(e) => setBuzz(e.target.checked)} /></label>}
      <div className="sheet-actions">
        {l && <button className="btn" onClick={async () => { const u = await listStore.remove(l.id); done(undefined); if (nav.get().overlay?.name === "list") openOverlay("lists"); toast(`${l.name} is off`, u); }}><I n="trash" /> Delete</button>}
        <button className="btn primary" disabled={!ok} onClick={() => void save()}><I n="tick" /> Save</button>
      </div>
    </>
  );
}

/* ---------- on Today, while it's its time ---------- */
export function ListLine({ day, nowMin }: { day: string; nowMin: number }) {
  const due = useLiveQuery(async () => { await db.settings.where("key").startsWith("list:").count(); await db.blocks.where("day").equals(day).count(); return dueLists(day, nowMin); }, [day, nowMin], [] as CheckList[]);
  if (!due.length) return null;
  const l = due[0], n = ticked(l, day).size;
  return (
    <button className="nx nx-strip cl-line" style={k("var(--accent)")} onClick={() => openOverlay("list", { id: l.id })} aria-label={`${l.name}: ${n} of ${l.steps.length} done. Open`}>
      <span className="nx-l">List</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="tick" size={16} tone={false} /></span>
      <b>{l.name}</b><small>{n} of {l.steps.length}{due.length > 1 ? ` · +${due.length - 1}` : ""}</small><Icon n="chevR" size={16} tone={false} />
    </button>
  );
}
