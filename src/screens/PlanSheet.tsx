/* A plan, to fix (Dec 29): its name, its day, its time, its place. Talk's "Change" and the dump's plans open it.
   Nothing is saved until Save. */
import { useState } from "react";
import type { SheetProps } from "../head/ui/sheets";
import type { Plan } from "../lib/plan-words";
import { minutes } from "../lib/time";
import { DayField, TimeField } from "../ui/DayPicker";

type Fix = Pick<Plan, "title" | "day" | "start" | "end" | "place">;
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function PlanSheet(p: SheetProps & { plan: Fix }) {
  const [f, setF] = useState<Fix>({ title: p.plan.title, day: p.plan.day, start: p.plan.start, end: p.plan.end, place: p.plan.place });
  const set = (x: Partial<Fix>) => setF((o) => ({ ...o, ...x }));
  // Moving the start takes the end along: an hour stays an hour.
  const start = (t: string | null) => { if (!t) { set({ start: null, end: null }); return; } const len = f.start && f.end ? Math.max(15, minutes(f.end) - minutes(f.start)) : 60; set({ start: t, end: hhmm(Math.min(minutes(t) + len, 1439)) }); };
  const wrong = !!f.start && !!f.end && f.end <= f.start;
  const save = () => p.done({ ...f, title: f.title.trim(), place: f.place?.trim() || null });
  return (
    <>
      <h2>Change it</h2>
      <div className="ps">
        <input className="field" aria-label="Name" value={f.title} maxLength={120} enterKeyHint="done" onChange={(e) => set({ title: e.target.value })} />
        <DayField label="Day" value={f.day} onPick={(d) => { if (d) set({ day: d }); }} />
        <div className="two">
          <TimeField label="Starts" value={f.start} empty="All day" clear="All day" onPick={start} />
          <TimeField label="Ends" value={f.end} empty="No end" lean={f.start && f.start >= "11:00" ? "pm" : undefined} onPick={(t) => set({ end: t })} />
        </div>
        {wrong && <p className="quiet ps-no">It ends before it starts.</p>}
        <input className="field" aria-label="Place" placeholder="Where" value={f.place ?? ""} maxLength={160} enterKeyHint="done" onChange={(e) => set({ place: e.target.value })} />
      </div>
      <div className="sheet-actions"><button className="btn primary" disabled={!f.title.trim() || wrong} onClick={save}>Save</button></div>
    </>
  );
}
