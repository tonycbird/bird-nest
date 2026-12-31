/* The study plan (Dec 26, X4): what's due, how far along, which evenings are for it. On Today, his Study time says what
   it's for, and an evening that went by with no word gets one gentle question. */
import { useState } from "react";
import { hear } from "../lib/hear";
import { useLiveQuery } from "dexie-react-hooks";
import { doneMins, hoursWord, logStudy, missStudy, studySaid, howLong, dueDay, makePlan, studyStore, studyView, type StudyPlan, type StudyView, type Turn } from "../lib/study";
import { db } from "../lib/db";
import * as H from "../head/store";
import { whenLabel } from "../lib/talk";
import { addDays, shortTime, today as todayKey } from "../lib/time";
import { WEEKDAY, dowOf } from "../lib/week";
import { toast } from "../lib/toast";
import { closeOverlay } from "../head/useHead";
import { Layer } from "../ui/Layer";
import { I, Icon } from "../ui/Icon";

/** Live: plans, tasks, the River and his week all move it. */
export function useStudy(day: string, nowMin: number): StudyView | null {
  return useLiveQuery(async () => {
    if (!(await db.settings.where("key").startsWith("study:").count())) return null;
    await db.tasks.where("status").equals("open").count(); await db.blocks.where("day").between(addDays(day, -1), addDays(day, 14), true, true).count(); await db.settings.get("week");
    return studyView(day, nowMin);
  }, [day, nowMin], null);
}
const dayWord = (d: string, today: string) => (d === today ? "Tonight" : d === addDays(today, 1) ? "Tomorrow" : whenLabel(d, today).length === 3 ? WEEKDAY[dowOf(d)] : `${WEEKDAY[dowOf(d)].slice(0, 3)} ${whenLabel(d, today)}`);
export const turnWords = (t: Turn, p: StudyPlan, today: string) => `Evening ${t.n} of ${t.of} · due ${dayWord(p.due, today).replace("Tonight", "today").replace("Tomorrow", "tomorrow")}`;

function PlanCard({ p, v, today }: { p: StudyPlan; v: StudyView; today: string }) {
  const [all, setAll] = useState(false);
  const mine = v.spread.turns.filter((t) => t.plan === p.id), short = v.spread.short.get(p.id) ?? 0, spare = v.spread.spare.get(p.id) ?? 0;
  const done = doneMins(p), pct = Math.min(100, Math.round((done / Math.max(1, p.mins)) * 100));
  const change = async (d: number) => { const cur = await studyStore.get(p.id); if (cur) await studyStore.save({ ...cur, mins: Math.max(30, doneMins(p) + 15, p.mins + d) }); };
  const shown = all ? mine : mine.slice(0, 4);
  return (
    <section className="st-card">
      <div className="st-head"><b>{p.title}</b><span>due {dayWord(p.due, today).replace("Tonight", "today").replace("Tomorrow", "tomorrow")}</span></div>
      <div className="cl-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
      <div className="st-row">
        <span className="grow">{done ? `${hoursWord(done)} of ${hoursWord(p.mins)}` : hoursWord(p.mins)}</span>
        <button className="btn sm" aria-label={`Less time for ${p.title}`} onClick={() => void change(-60)}>– 1h</button>
        <button className="btn sm" aria-label={`More time for ${p.title}`} onClick={() => void change(60)}>+ 1h</button>
      </div>
      {short > 0 && <p className="st-short">About {hoursWord(short)} won't fit before it's due. Ask in Talk: “block 2 hours Monday for {p.title.toLowerCase().split(" ").at(-1)}”.</p>}
      {shown.map((t, i) => <div key={t.day + t.start} className="st-t"><span>{dayWord(t.day, today)}</span><span>{t.start ? shortTime(t.start) : ""}</span><span>{hoursWord(t.mins)}</span>{i === 0 && <em>next</em>}</div>)}
      {mine.length > 4 && <button className="st-more" onClick={() => setAll(!all)}>{all ? "Show less" : `${mine.length - 4} more`}</button>}
      {!short && mine.length > 0 && <p className="quiet st-sp">{spare > 0 ? `${spare} ${spare === 1 ? "evening" : "evenings"} to spare.` : "Just in time."}</p>}
      <div className="st-acts">
        <button className="btn sm" onClick={async () => { const u = await logStudy(p.id, today, 45); toast("45 minutes counted", u); }}><I n="plus" /> 45 min</button>
        <button className="btn sm" onClick={async () => { const u = p.taskId ? await H.completeTask(p.taskId) : await studyStore.save({ ...p, off: true }); toast(`${p.title}: finished. Well done.`, u); }}><I n="tick" /> Finished</button>
        <span className="grow" />
        <button className="btn quiet sm" onClick={async () => { const u = await studyStore.save({ ...p, off: true }); toast("Plan off. The due date stays in Head.", u); }}>Stop planning</button>
      </div>
    </section>
  );
}

export function StudySheet() {
  const today = todayKey();
  const v = useStudy(today, new Date().getHours() * 60 + new Date().getMinutes());
  const [text, setText] = useState("");
  const add = async () => {
    const t = hear(text, today).trim(); if (!t) return;
    // Here it's all study, so the words don't have to sound like school: "commentary Jan 9 6 hours".
    const s = studySaid(t, today) ?? (() => { const mins = howLong(t), d = dueDay(t.replace(/,?\s*(?:about |around )?(?:\d+(?:\.\d+)?|an?|half an) ?(?:hours?|hrs?|minutes?|mins?)\b/i, " "), today); return d && d.rest.trim() ? { title: d.rest.replace(/^[\s,]+|[\s,]+$/g, "").replace(/^./, (c) => c.toUpperCase()), due: d.day, mins } : null; })();
    if (!s) { toast("Say what, the day it's due, and about how long."); return; }
    const { undo } = await makePlan(s.title, s.due, s.mins ?? 180);
    setText(""); toast(s.mins ? "Planned" : "Planned for 3 hours. Change it with + and –.", undo);
  };
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall st" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Study plan">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>Study plan</h2>
        <p className="lede">{v?.plans.length ? "One thing an evening. Miss one and it moves along." : "Say what's due and about how long. Perch spreads it over your Study time."}</p>
        {v?.plans.sort((a, b) => a.due.localeCompare(b.due)).map((p) => <PlanCard key={p.id} p={p} v={v} today={today} />)}
        <div className="row mo-add">
          <input className="field" placeholder="Greek paper, January 9, 6 hours" value={text} aria-label="Add what's due" enterKeyHint="done" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} />
          <button className="btn" aria-label="Plan it" disabled={!text.trim()} onClick={() => void add()}><I n="plus" /></button>
        </div>
      </div>
    </div></Layer>
  );
}

/** "Did last night's Greek paper happen?" Once, until the next Study time. */
export function StudyAsk({ v, today }: { v: StudyView | null; today: string }) {
  if (!v?.ask) return null;
  const { plan, turn } = v.ask;
  return (
    <div className="nx nx-strip dd-strip dd-ask">
      <span className="nx-l">Study</span><span className="nx-t" />
      <span className="nx-ic"><Icon n="study" size={16} /></span>
      <span className="dd-body"><b>{plan.title} {turn.day === today ? "tonight" : "last night"}?</b>
        <span className="dd-chips">
          <button className="chip" onClick={async () => { const u = await logStudy(plan.id, turn.day, turn.mins); toast("Counted", u); }}>Did it</button>
          <button className="chip" onClick={async () => { const u = await missStudy(plan.id, turn.day); toast("No problem. It moves along.", u); }}>Didn't happen</button>
        </span>
      </span>
    </div>
  );
}
