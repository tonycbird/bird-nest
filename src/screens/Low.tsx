/* The days until payday (Dec 29, his pick #2): what the bank will hold each day, the day it runs short marked by a word and
   a pattern (never only a color), what comes out, and one thing to do about it. */
import { AHEAD, lowFix, lowTitle, lowWhy, type LowDay } from "../lib/low";
import { $ } from "../lib/afford";
import { dayWord, quietWords, useMoneyNow } from "../lib/money-day";
import { owed, total, usd, useJobs } from "../lib/jobs";
import { closeOverlay, openOverlay } from "../head/useHead";
import { keyLabel, today as todayKey } from "../lib/time";
import { WEEKDAY, dowOf } from "../lib/week";
import { Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function LowSheet() {
  const day = todayKey(), m = useMoneyNow(day), due = owed(useJobs());
  const k = m?.low ?? null, l = k?.low ?? null;
  if (m === undefined) return null;
  // Up to payday, or a day past the trouble if it comes after.
  const to = k ? [k.payday, l ? l.date : k.payday].sort()[1] : "", days = k ? k.days.filter((d) => d.date <= to).slice(0, AHEAD + 1) : [];
  const most = Math.max(1, ...days.filter((d) => !d.in).map((d) => d.balance)), outs = days.flatMap((d) => [...(d.in ? [{ date: d.date, name: "Paycheck", amount: d.in }] : []), ...d.out.map((o) => ({ date: d.date, name: o.name, amount: -o.amount }))]);
  const word = (d: LowDay) => (d.date === l?.date ? "short" : d.date === k?.payday ? "pay" : ""); // once each, so the words never touch
  return (
    <Layer><div className="scrim" onClick={closeOverlay}>
      <div className="sheet has-x tall low" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Until payday">
        <button className="sheet-x" aria-label="Close" onClick={closeOverlay}><Icon n="close" size={18} tone={false} /></button>
        <h2>{l ? lowTitle(l, day) : k ? "You're clear to payday" : "Until payday"}</h2>
        <p className="lede">{l ? lowWhy(l) : k?.least ? `The lowest is about ${$(k.least.balance)}, ${dayWord(k.least.date, day)}.` : m?.quiet ? `${quietWords(m.quiet, day)}. ${m.quiet.login ? "It's in Settings, under Bank." : "Perch needs a fresh balance to see this, and keeps checking."}` : "Perch needs a fresh balance from your bank to see this. It checks a few times a day."}</p>
        {days.length > 1 && (
          <div className={"lw-bars" + (days.length > 9 ? " many" : "")} role="img" aria-label={days.map((d) => `${WEEKDAY[dowOf(d.date)]} ${d.balance < -0.5 ? `${$(-d.balance)} short` : $(d.balance)}`).join(", ")}>
            {days.map((d) => <span key={d.date} className={"lw-b" + (d.balance < -0.5 ? " short" : "") + (d.in ? " pay" : "")}><i style={{ height: `calc((100% - 42px) * ${d.balance < -0.5 ? 0.12 : Math.min(1, Math.max(0.06, (d.balance / most) * 0.94)).toFixed(3)})` }} /><small>{WEEKDAY[dowOf(d.date)].slice(0, days.length > 9 ? 1 : 3)}</small><em>{word(d)}</em></span>)}
          </div>
        )}
        {l && (
          <div className="lw-fix">
            <Icon n="idea" size={18} /><div><b>{lowFix(l, day)}</b>
            {due.length > 0 && <button className="btn sm" onClick={() => openOverlay("jobs")}>{due.length === 1 ? `${due[0].client || due[0].what} owes you ${usd(total(due[0], Date.now()))}` : `${usd(due.reduce((n, j) => n + total(j, Date.now()), 0))} of jobs aren't paid yet`}</button>}</div>
          </div>
        )}
        {outs.length > 0 && <><div className="lbl">What moves</div>
          <div className="lw-list">{outs.map((o, i) => <div key={i} className="kv"><span>{o.name}<small>{o.date === day ? "Today" : keyLabel(o.date).replace(" · ", ", ")}</small></span><b className="mnum">{o.amount > 0 ? "+" : ""}{$(Math.abs(o.amount))}</b></div>)}</div></>}
        {k && <p className="quiet lw-how">From your bank's balance, your bills{k.pace >= 1 ? `, and about ${$(k.pace)} a day of everyday spending` : ""}. {cap(l ? "It updates each time the bank does." : "Perch speaks up if a day turns short.")}</p>}
      </div>
    </div></Layer>
  );
}
