/* Sunday's money page (Dec 31), in Plan your week: what last week took, what this week needs, what to watch, and a text to Abby.
   And what goes out every month without a bill for it (Money → Every month). */
import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { moneyWeek, useSubs } from "../lib/budget";
import { useFocus } from "../lib/focus";
import { fmtMoney } from "../lib/money";
import { dayWord, MONTHS } from "../lib/money-words";
import { perMonth, subsTotal, type Sub } from "../lib/subs";
import { moneyText, worthMoney, type WeekMoney } from "../lib/week-money";
import { useSheet, waitingAsks } from "../lib/sheet";
import { openAsks } from "./AbbySheet";
import { BillSheet, EnvelopeSheet, SortSheet } from "./MoneySheets";
import { I, Icon } from "../ui/Icon";
import { Layer } from "../ui/Layer";

const $0 = (n: number) => fmtMoney(n, true), MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => `${MON[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}`, cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** undefined while it's worked out; null when Money is off, hasn't begun, or has nothing to say. */
export function useMoneyWeek(today: string, start: string): WeekMoney | null | undefined {
  const on = useFocus().money;
  return useLiveQuery(async () => { if (!on) return null; const w = await moneyWeek(today, start).catch(() => null); return w && worthMoney(w) ? w : null; }, [on, today, start], undefined);
}
const upWords = (s: Sub) => `${s.name} went up ${fmtMoney(s.amount - (s.was ?? s.amount))}`;

export function MoneyWeekPage({ w, today }: { w: WeekMoney; today: string }) {
  const [env, setEnv] = useState<string | null>(null), [sort, setSort] = useState<{ ids?: string[] } | null>(null), [bill, setBill] = useState<{ id?: string; cat?: string } | null>(null), asks = waitingAsks(useSheet().info).length;
  const month = MONTHS[+today.slice(5, 7) - 1], look = w.watch.length + w.up.length + (w.toSort ? 1 : 0) + (asks ? 1 : 0);
  return (
    <>
      <h2>Money</h2>
      <p className="lede">{w.left < -0.5 ? `${month}'s buckets are ${$0(-w.left)} over.` : `${$0(w.left)} left in ${month}'s buckets.`}{w.live != null && w.until ? (w.live < -0.5 ? ` The bank comes up ${$0(-w.live)} short before ${dayWord(w.until, today)}.` : ` ${$0(Math.max(0, w.live))} in the bank until payday, ${dayWord(w.until, today)}, after bills.`) : ""}</p>
      {w.spent > 0 && <>
        <div className="lbl">{w.partial ? `Since ${short(w.from)}` : "Last week"}</div>
        <div className="card mw">
          <div className="kv"><b>Spent</b><b className="mnum">{$0(w.spent)}</b></div>
          {w.top.slice(0, 4).map((t) => <div key={t.key ?? "none"} className="kv"><span>{t.name}</span><span className="mnum">{$0(t.amount)}</span></div>)}
          {w.less > 0 && <p className="quiet mnote">{$0(w.less)} less than the week before.</p>}
        </div>
      </>}
      {(w.bills.length > 0 || w.pay) && <>
        <div className="lbl">This week</div>
        <div className="card mw">
          {[...w.bills.map((b) => ({ ...b, pay: false })), ...(w.pay ? [{ name: "Payday", amount: w.pay.amount, date: w.pay.date, pay: true }] : [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.pay ? -1 : 1)).map((b) => (
            <div key={b.name + b.date} className="kv">{b.pay ? <b><I n="coin" /> {b.name}</b> : <span>{b.name}</span>}<span className="mnum"><small>{cap(dayWord(b.date, today))}</small> {b.pay ? <b>+{$0(b.amount)}</b> : $0(b.amount)}</span></div>
          ))}
        </div>
      </>}
      {look > 0 && <>
        <div className="lbl">Worth a look</div>
        <div className="card mw">
          {w.watch.map((r) => <button key={r.key} className="kv mtx" onClick={() => setEnv(r.key)}><span>{r.name}</span><span className="mnum">{r.over ? <b className="mneg">{$0(-r.left)} over</b> : <>{$0(r.left)} left <small>of {$0(r.avail)}</small></>} <I n="chevR" /></span></button>)}
          {w.up.map((s) => <div key={s.key} className="kv"><span>{upWords(s)}</span><span className="mnum">{fmtMoney(s.amount)} <small>was {fmtMoney(s.was!)}</small></span></div>)}
          {w.toSort > 0 && <button className="kv mtx" onClick={() => setSort({})}><span><I n="sort" /> {w.toSort} to sort</span><I n="chevR" /></button>}
          {asks > 0 && <button className="kv mtx" onClick={() => openAsks()}><span><I n="talk" /> Abby asks</span><span className="muted">{asks} <I n="chevR" /></span></button>}
        </div>
      </>}
      {env && <EnvelopeSheet month={today.slice(0, 7)} envKey={env} onClose={() => setEnv(null)} onSort={(ids) => setSort({ ids })} onBill={(id, cat) => setBill({ id, cat })} />}
      {bill && <BillSheet key={bill.id ?? "new"} id={bill.id} cat={bill.cat} onClose={() => setBill(null)} />}
      {sort && <SortSheet month={today.slice(0, 7)} ids={sort.ids} onClose={() => setSort(null)} />}
    </>
  );
}
/** The text, opened in Messages with her number when Perch knows it. */
export async function textAbbyMoney(w: WeekMoney, today: string): Promise<void> {
  const S = await import("../lib/share-week");
  window.location.href = S.smsHref(await S.numberOf("Abby"), moneyText(w, today, MONTHS[+today.slice(5, 7) - 1]));
}

/* ---------- Money → Every month ---------- */
export function SubsRow({ onOpen }: { onOpen: () => void }) {
  const subs = useSubs();
  if (!subs?.length) return null;
  return <button className="kv mtx" onClick={onOpen}><span><I n="refresh" /> Every month</span><span className="muted">{$0(subsTotal(subs))} <I n="chevR" /></span></button>;
}
export function SubsSheet({ onClose }: { onClose: () => void }) {
  const subs = useSubs() ?? [];
  return (
    <Layer><div className="scrim" onClick={onClose}>
      <div className="sheet has-x msheet money" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Every month">
        <button className="sheet-x" aria-label="Close" onClick={onClose}><Icon n="close" size={18} tone={false} /></button>
        <h2>Every month</h2>
        <p className="quiet">{subs.length === 1 ? "One thing goes" : `${subs.length} things go`} out by {subs.length === 1 ? "itself" : "themselves"}: {fmtMoney(subsTotal(subs))} a month. Found in the bank's list. Your bills aren't in here.</p>
        {subs.map((s) => (
          <div key={s.key} className="kv"><span className="mline"><span className="mname">{s.name}</span></span>
            <span className="mnum">{s.was != null && s.upOn && Date.now() - Date.parse(s.upOn) < 62 * 864e5 && <span className="mtag">up {fmtMoney(s.amount - s.was)}</span>} {fmtMoney(s.amount)} <small>{s.every === "year" ? `a year, ${$0(perMonth(s))} a month` : short(s.last)}</small></span></div>
        ))}
      </div>
    </div></Layer>
  );
}
