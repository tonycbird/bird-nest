/* The two rings on Today and at the end of Close the day (ROADMAP N5). Filled + a check when done,
   an empty ring when not: shape, not color, says which (red-green color blind). Tap: this week. */
import { useEffect, useState } from "react";
import { useDays, restDays, weekDots, RINGS, type Ring } from "../lib/days";
import { useOne } from "../lib/morning";
import { openOverlay, useHeadData } from "../head/useHead";
import { openSheet, type SheetProps } from "../head/ui/sheets";
import { Icon } from "./Icon";

const WD = ["S", "M", "T", "W", "T", "F", "S"];

function useRest() {
  const [isRest, setRest] = useState<(d: string) => boolean>(() => () => false);
  useEffect(() => { let live = true; void restDays().then((f) => { if (live) setRest(() => f); }); return () => { live = false; }; }, []);
  return isRest;
}

/** Which rings are closed for a day. */
export function useRings(day: string): Record<Ring, boolean> {
  const days = useDays();
  const one = useOne(day);
  const { data } = useHeadData();
  const m = days[day] ?? {};
  const oneDone = !!m.one || !!(one && (one.done || (one.taskId && data.tasks.get(one.taskId)?.status === "done")));
  return { one: oneDone, close: !!m.close };
}

export function RingRow({ day, big }: { day: string; big?: boolean }) {
  const on = useRings(day);
  const label = RINGS.map((r) => `${r.label} ${on[r.key] ? "done" : "not yet"}`).join(", ") + (on.close ? ". Day closed" : "");
  return (
    <button className={"rings" + (big ? " big" : "")} aria-label={label} onClick={() => void openSheet(WeekSheet, { day })}>
      {RINGS.map((r) => (
        <span key={r.key} className={"rg" + (on[r.key] ? " on" : "")}>
          <span className="rg-o">{on[r.key] && <Icon n="tick" size={big ? 16 : 12} tone={false} />}</span>
          <small>{r.label}</small>
        </span>
      ))}
      {on.close && <span className="rg-streak">Day closed</span>}
    </button>
  );
}

function WeekSheet({ day, done }: SheetProps & { day: string }) {
  const days = useDays();
  const isRest = useRest();
  const dots = weekDots(days, day, isRest);
  return (
    <div className="week-sheet">
      <h2 className="sh-title">This week</h2>
      <div className="wk-dots">
        {dots.map((d) => (
          <span key={d.day} className={"wk " + d.dot} aria-label={`${d.day}: ${d.dot === "closed" ? "closed" : d.dot === "rest" ? "rest day" : d.dot === "missed" ? "not closed" : d.dot === "today" ? "today" : "ahead"}`}>
            <span className="wk-o">{d.dot === "closed" ? <Icon n="tick" size={13} tone={false} /> : d.dot === "rest" ? "–" : ""}</span>
            <small>{WD[new Date(d.day + "T12:00:00Z").getUTCDay()]}</small>
          </span>
        ))}
      </div>
      <p className="lede" style={{ marginTop: 14 }}>A check is a day you closed. A line is a day of rest. An empty one is just a day.</p>
      <div className="sheet-actions"><button className="btn" onClick={() => { done(undefined); openOverlay("wins"); }}>Your wins</button><button className="btn primary" onClick={() => done(undefined)}>Done</button></div>
    </div>
  );
}
