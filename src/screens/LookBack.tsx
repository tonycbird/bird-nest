/* The first page of Plan your week: last week. Done, days closed, and what keeps getting moved. */
import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useHeadData } from "../head/useHead";
import * as H from "../head/store";
import { loadDays, restDays } from "../lib/days";
import { listStore } from "../lib/lists";
import { countOf, lookBack, worthIt, type LookBack } from "../lib/lookback";
import { studyStore } from "../lib/study";
import { toast } from "../lib/toast";
import { Icon } from "../ui/Icon";

const WD = ["S", "M", "T", "W", "T", "F", "S"];

/** undefined while it's being worked out; null when there's nothing worth showing. */
export function useLookBack(start: string): LookBack | null | undefined {
  const { data, ready } = useHeadData();
  // Read together, so it never decides "nothing to show" from a half-loaded phone (it did, now and then, on Safari).
  const got = useLiveQuery(async () => { const [days, lists, plans] = await Promise.all([loadDays(), listStore.all(), studyStore.all()]); return { days, lists: lists.sort((a, b) => a.made - b.made), plans }; }, []);
  const [isRest, setRest] = useState<((d: string) => boolean) | null>(null);
  useEffect(() => { let live = true; void restDays().then((f) => { if (live) setRest(() => f); }); return () => { live = false; }; }, []);
  return useMemo(() => {
    if (!isRest || !ready || !got) return undefined;
    const l = lookBack(start, [...data.tasks.values()], got.days, isRest, got.lists, got.plans);
    return worthIt(l) ? l : null;
  }, [data, ready, got, isRest, start]);
}

export function LastWeek({ l }: { l: LookBack }) {
  const [all, setAll] = useState(false);
  const n = countOf(l), show = all ? l.done : l.done.slice(0, 5);
  const act = async (id: string, title: string, what: "someday" | "keep" | "go") => {
    const u = what === "go" ? await H.deleteTask(id) : await H.updateTask(id, what === "someday" ? { someday: true, when: null, reschedules: 0 } : { reschedules: 0 }, { history: "decided in Plan your week" });
    toast(what === "go" ? "Let go" : what === "someday" ? "Someday" : `Keeping “${title.slice(0, 28)}”`, u);
  };
  return (
    <>
      <h2>Last week</h2>
      <p className="lede">{n ? `You got ${n} ${n === 1 ? "thing" : "things"} done${l.more ? `, ${l.more} more than the week before` : ""}.` : "A quiet week on the list. That's allowed."}</p>
      {l.closed > 0 && <div className="wk-dots lb-dots" role="img" aria-label={`${l.closed} of ${l.workdays} days closed`}>
        {l.dots.map((d) => (
          <span key={d.day} className={"wk " + d.dot}>
            <span className="wk-o">{d.dot === "closed" ? <Icon n="tick" size={13} tone={false} /> : d.dot === "rest" ? "–" : ""}</span>
            <small>{WD[new Date(d.day + "T12:00:00Z").getUTCDay()]}</small>
          </span>
        ))}
      </div>}
      <p className="quiet lb-sub">{[l.closed ? `${l.closed} ${l.closed === 1 ? "day" : "days"} closed` : "", l.study >= 15 ? `${l.study >= 60 ? `${+(l.study / 60).toFixed(1)} hours` : `${l.study} minutes`} of study` : ""].filter(Boolean).join(" · ")}</p>
      {show.length > 0 && (
        <div className="cd-wins lb-wins">
          {show.map((w) => <div key={w} className="cd-win"><span className="cd-tick"><Icon n="tick" size={13} tone={false} /></span><span className="grow">{w}</span></div>)}
          {!all && l.done.length > 5 && <button className="btn quiet sm" onClick={() => setAll(true)}>{l.done.length - 5} more</button>}
        </div>
      )}
      {l.dragging.length > 0 && (
        <>
          <div className="lbl lb-lbl">Keeps getting moved</div>
          <div className="tlist">
            {l.dragging.map((t) => (
              <div key={t.id} className="lb-drag">
                <span className="lb-t">{t.title}<small>Moved {t.reschedules} times</small></span>
                <span className="dd-chips">
                  <button className="chip" onClick={() => void act(t.id, t.title, "keep")}>Keep it</button>
                  <button className="chip" onClick={() => void act(t.id, t.title, "someday")}>Someday</button>
                  <button className="chip" onClick={() => void act(t.id, t.title, "go")}>Let it go</button>
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
