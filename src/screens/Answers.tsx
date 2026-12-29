/* Dec 10: invites to answer and double-bookings, on one line under Today's coach, and a sheet to answer them
   with one tap. Claude's next calendar check sends the answers to Google (src/lib/answers.ts). */
import { useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type CalEvent } from "../lib/db";
import { answer, doublesIn, toAnswer, useSaid, type Answer } from "../lib/answers";
import { calendarNames, dayPrefs, pickedCalendars } from "../lib/autofill";
import { addDays, keyLabel, shortTime } from "../lib/time";
import { useToast } from "../lib/toast";
import { Layer } from "../ui/Layer";
import { Icon } from "../ui/Icon";
import { useOver } from "../lib/guard";

/* Open from anywhere (a buzz: /?open=answers). */
let open = false;
const subs = new Set<() => void>();
export function openAnswers(on = true) { open = on; subs.forEach((f) => f()); }
const useOpen = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => open, () => open);

function useWaiting(today: string, nowMin: number) {
  useSaid(); // redraw after an answer
  return useLiveQuery(async () => {
    const all = await db.calendar.toArray();
    const picked = pickedCalendars(await dayPrefs(), calendarNames(all));
    const week = all.filter((e) => e.day >= today && e.day <= addDays(today, 6));
    return { invites: toAnswer(week, picked, today, nowMin), doubles: doublesIn(week, picked, today, nowMin) };
  }, [today, Math.floor(nowMin / 15)], { invites: [] as CalEvent[], doubles: [] as ReturnType<typeof doublesIn> });
}

const k = (c: string) => ({ "--k": c } as React.CSSProperties);
const when = (e: CalEvent, today: string) =>
  `${e.day === today ? "Today" : e.day === addDays(today, 1) ? "Tomorrow" : keyLabel(e.day)}${e.start && !e.all_day ? ` · ${shortTime(e.start)}` : " · all day"}`;
const place = (e: CalEvent) => (e.location ? e.location.split(",")[0].trim() : "");

/** The line on Today: "2 invites to answer · 1 double-booked". Nothing when there's nothing. */
export function AnswersLine({ today, nowMin }: { today: string; nowMin: number }) {
  const w = useWaiting(today, nowMin);
  const on = useOpen();
  const n = w.invites.length, d = w.doubles.length;
  if (!n && !d && !on) return null;
  const text = [n ? `${n} invite${n === 1 ? "" : "s"} to answer` : "", d ? `${d} double-booked` : ""].filter(Boolean).join(" · ");
  return (
    <>
      {(n > 0 || d > 0) && (
        <button className="nx nx-strip" style={k("var(--c-cal)")} onClick={() => openAnswers()} aria-label={`${text}. Open`}>
          <span className="nx-l">Answer</span><span className="nx-t" />
          <span className="nx-ic"><Icon n="calendar" size={16} /></span>
          <b>{text}</b><Icon n="chevR" size={16} tone={false} />
        </button>
      )}
      {on && <AnswersSheet today={today} invites={w.invites} doubles={w.doubles} onClose={() => openAnswers(false)} />}
    </>
  );
}

function AnswersSheet({ today, invites, doubles, onClose }: { today: string; invites: CalEvent[]; doubles: ReturnType<typeof doublesIn>; onClose: () => void }) {
  const toast = useToast();
  const say = async (e: CalEvent, a: Answer) => {
    const undo = await answer(e, a);
    toast(`${a === "accepted" ? "Yes" : a === "tentative" ? "Maybe" : "No"} · ${e.title}`, undo);
  };
  const keep = async (go: CalEvent, skip: CalEvent) => {
    const u1 = await answer(skip, "declined");
    const u2 = go.rsvp === "needsAction" ? await answer(go, "accepted") : null;
    toast(`Going to ${go.title}. Claude will decline ${skip.title}.`, async () => { await u1(); await u2?.(); });
  };
  const empty = !invites.length && !doubles.length, over = useOver(invites);
  return (
    <Layer><div className="scrim" onClick={onClose}>
      <div className="sheet has-x" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Answer your calendar">
        <button className="sheet-x" aria-label="Close" onClick={onClose}><Icon n="close" size={18} tone={false} /></button>
        <h2>{empty ? "All answered" : "Your calendar"}</h2>
        {doubles.map((p) => (
          <section key={p.a.id + p.b.id} className="ans">
            <div className="lbl">{when(p.a, today).split(" · ")[0]} · two at once</div>
            <p className="ans-q">Which one are you going to?</p>
            <div className="ans-pick">
              {[p.a, p.b].map((e, i) => (
                <button key={e.id} className="ans-c" onClick={() => void keep(e, i ? p.a : p.b)}>
                  <b>{e.title}</b><small>{shortTime(e.start)}{e.end ? `–${shortTime(e.end)}` : ""}{place(e) ? ` · ${place(e)}` : ""}</small>
                </button>
              ))}
            </div>
          </section>
        ))}
        {invites.length > 0 && <div className="lbl" style={{ marginTop: doubles.length ? 18 : 0 }}>Needs an answer</div>}
        {invites.map((e) => (
          <section key={e.id} className="ans">
            <b className="ans-t">{e.title}</b>
            <small className="ans-w">{when(e, today)}{place(e) ? ` · ${place(e)}` : ""}</small>
            {over.has(e.id) && <span className="over"><Icon n="heart" size={14} tone={false} /> {over.get(e.id)!.replace(/^./, (c) => c.toUpperCase())}</span>}
            <div className="ans-b" role="group" aria-label={`Answer ${e.title}`}>
              <button className="btn" onClick={() => void say(e, "accepted")}>Yes</button>
              <button className="btn" onClick={() => void say(e, "tentative")}>Maybe</button>
              <button className="btn" onClick={() => void say(e, "declined")}>No</button>
            </div>
          </section>
        ))}
        <p className="quiet" style={{ marginTop: 14 }}>{empty ? "Nothing waiting on you." : "Claude sends your answers to Google at its next calendar check."}</p>
      </div>
    </div></Layer>
  );
}
