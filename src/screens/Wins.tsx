/* Your wins (Dec 26): the nest up close, the month, his records, and what the bird has brought home. Opened from the nest
   or the rings. Only good news lives here: a day that didn't close is just an empty circle. */
import { useEffect, useMemo, useState } from "react";
import { closeOverlay, useHeadData } from "../head/useHead";
import { nextTreasure, TREASURES, treasuresOf, twigsOf } from "../lib/birdlife";
import { monthGrid, restDays, useDays } from "../lib/days";
import { recordsOf } from "../lib/records";
import { setSetting } from "../lib/settings";
import { today as todayKey } from "../lib/time";
import { Nest, TreasurePic } from "../ui/Nest";
import { Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";
import { useBird } from "../ui/Wire";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const short = (d: string) => `${MONTHS[+d.slice(5, 7) - 1].slice(0, 3)} ${+d.slice(8)}`;
const shift = (m: string, by: number) => { const [y, n] = m.split("-").map(Number), d = new Date(Date.UTC(y, n - 1 + by, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

export function Wins() {
  const today = todayKey(), days = useDays(), bird = useBird(), { data } = useHeadData();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [naming, setNaming] = useState(false), [name, setName] = useState("");
  const [isRest, setRest] = useState<((d: string) => boolean) | null>(null);
  useEffect(() => { let live = true; void restDays().then((f) => { if (live) setRest(() => f); }); return () => { live = false; }; }, []);
  const twigs = twigsOf(days), got = treasuresOf(twigs), next = nextTreasure(twigs);
  const rec = useMemo(() => recordsOf([...data.tasks.values()], month), [data, month]);
  const first = Object.keys(days).sort()[0]?.slice(0, 7) ?? today.slice(0, 7);
  const save = () => { const n = name.trim().slice(0, 18); if (n) void setSetting("bird", { ...bird, name: n.charAt(0).toUpperCase() + n.slice(1) }); setNaming(false); };
  const shut = monthGrid(month).filter((d) => d && days[d]?.close).length;
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall wins" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Your wins">
        <div className="grab" />
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <div className="wn-hero">
          <svg className="wn-wire" viewBox="0 0 340 172" preserveAspectRatio="none" aria-hidden="true"><path d="M0 150Q170 176 340 144" /></svg>
          <Nest n={twigs} size={156} treasures={got.map((t) => t.key)} bird={{ eye: "happy" }} />
        </div>
        {naming ? (
          <form className="wn-name" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <input className="field" autoFocus aria-label="His name" placeholder="His name" maxLength={18} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn primary" type="submit">Save</button>
          </form>
        ) : <button className="wn-title" onClick={() => { setName(bird.name ?? ""); setNaming(true); }}>{bird.name ? <span>{bird.name}{/s$/i.test(bird.name) ? "'" : "'s"} nest</span> : "Give him a name"}<Icon n="edit" size={15} tone={false} /></button>}
        <p className="lede wn-lede">{twigs ? `${twigs} ${twigs === 1 ? "twig" : "twigs"}, one for every day you closed.` : "Close a day and he adds his first twig."}{next ? ` ${next.at - twigs === 1 ? "One more" : `${next.at - twigs} more`} and he brings home ${next.name.charAt(0).toLowerCase()}${next.name.slice(1)}.` : ""}</p>

        <div className="wn-stats">
          <div><b>{twigs}</b><span>{twigs === 1 ? "day" : "days"} closed</span></div>
          <div><b>{shut}</b><span>in {MONTHS[+month.slice(5) - 1]}</span></div>
          <div><b>{rec.total}</b><span>things done</span></div>
        </div>

        <div className="wn-month">
          <button className="wn-go" aria-label="Month before" disabled={month <= first} onClick={() => setMonth(shift(month, -1))}><Icon n="chevL" size={18} tone={false} /></button>
          <b>{MONTHS[+month.slice(5) - 1]}{month.slice(0, 4) !== today.slice(0, 4) ? ` ${month.slice(0, 4)}` : ""}</b>
          <button className="wn-go" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shift(month, 1))}><Icon n="chevR" size={18} tone={false} /></button>
        </div>
        <div className="wn-grid" role="img" aria-label={`${MONTHS[+month.slice(5) - 1]}: ${shut} ${shut === 1 ? "day" : "days"} closed`}>
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <small key={i}>{d}</small>)}
          {monthGrid(month).map((d, i) => d ? <span key={d} className={"wn-d" + (days[d]?.close ? " on" : d > today ? " ahead" : isRest?.(d) ? " rest" : "") + (d === today ? " now" : "")}>{days[d]?.close ? <Icon n="tick" size={13} tone={false} /> : +d.slice(8)}</span> : <span key={"x" + i} />)}
        </div>
        <p className="quiet wn-rec">{[`${shut} ${shut === 1 ? "day" : "days"} closed`, rec.month ? `${rec.month} ${rec.month === 1 ? "thing" : "things"} done` : ""].filter(Boolean).join(" · ")}{rec.best && rec.best.n > 1 ? <><br />Your biggest day: {rec.best.n} things, {short(rec.best.day)}</> : null}</p>

        <div className="lbl wn-lbl">Brought home</div>
        <div className="wn-found">
          {TREASURES.map((t) => { const has = t.at <= twigs; return <div key={t.key} className={"wn-t" + (has ? "" : " not")}>{has ? <TreasurePic k={t.key} size={44} /> : <span className="wn-q">{t.at}</span>}<small>{has ? t.name : `${t.at} days`}</small></div>; })}
        </div>
      </div>
    </div></Layer>
  );
}
